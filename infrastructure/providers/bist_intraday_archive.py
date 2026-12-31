"""Post-close BIST cash bars from publicly published dated bist-veri files.

Keep only actual regular-session trades. No quote polling, gap filling or
combining the closing auction with a 17:45 bar.
"""

import gzip
import io
import json
import logging
import math
import os
import tempfile
import time
import zlib
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache
from pathlib import Path

import httpx

from infrastructure.providers.bist_daily import last_day_for_history
from infrastructure.providers.exchange_calendar import (
    ISTANBUL,
    bist_regular_end,
    bist_slot,
    session_calendar,
)

ARCHIVE = "bist_intraday_archive"
URL = "https://raw.githubusercontent.com/altuguven-lab/bist-veri/main/data/arsiv/intraday15"
PERIODS = {"15m": 1, "30m": 2, "1h": 4, "2h": 8, "4h": 16}
MAX_BYTES = 192 * 1024
MAX_JSON = 512 * 1024
SESSION_COUNT = 18
logger = logging.getLogger(__name__)


def _parse(data, day, symbols):
    if len(data) > MAX_BYTES:
        raise ValueError("Oversized intraday archive")
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as source:
        raw = source.read(MAX_JSON + 1)
    if len(raw) > MAX_JSON:
        raise ValueError("Oversized session")
    obj = json.loads(raw)
    if not isinstance(obj, dict) or (
        obj.get("tarih") != day.isoformat()
        or obj.get("aralik") != "15m"
        or obj.get("saat_dilimi") != "Europe/Istanbul"
        or obj.get("kaynak") != "yfinance"
        or not isinstance(obj.get("veri"), dict)
        or len(obj["veri"]) > 150
    ):
        raise ValueError("Unexpected intraday metadata")
    opening = datetime(day.year, day.month, day.day, 10, tzinfo=ISTANBUL)
    count = (bist_regular_end(day) - opening) // timedelta(minutes=15)
    slots = {}
    for i in range(count):
        dt = opening + timedelta(minutes=15 * i)
        slots[dt.strftime("%H:%M")] = dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    result = {}
    for symbol, entries in obj["veri"].items():
        if symbol not in symbols or not isinstance(entries, list) or len(entries) > 40:
            continue
        rows = []
        for entry in entries:
            if not isinstance(entry, list) or len(entry) != 6:
                continue
            hhmm, o, h, low, c, v = entry
            if not isinstance(hhmm, str) or hhmm not in slots:
                continue
            if not all(
                type(n) in (int, float) and math.isfinite(n) and 0 < n < 1e18 for n in entry[1:]
            ):
                continue
            if not low <= min(o, c) <= max(o, c) <= h:
                continue
            stamp = slots[hhmm]
            if rows and rows[-1][0] >= stamp:
                # Duplicate or unordered times make this session ambiguous.
                rows = []
                break
            rows.append([stamp, o, h, low, c, v])
        if rows:
            result[symbol] = rows
    if not result or len(result) > 120:
        raise ValueError("Unexpected intraday scope")
    return result


def _download(client, day, deadline):
    url = f"{URL}/{day:%Y/%m/%d}.json.gz"
    with client.stream("GET", url) as response:
        if response.status_code == 404:
            return None
        response.raise_for_status()
        data = bytearray()
        for chunk in response.iter_raw(chunk_size=16384):
            if len(data) + len(chunk) > MAX_BYTES or time.monotonic() > deadline:
                raise ValueError("Intraday session download exceeded budget")
            data.extend(chunk)
        return data


def _store(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        temp = Path(tmp.name)
        try:
            tmp.write(data)
            tmp.close()
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


_ERRORS = (
    httpx.HTTPError,
    ValueError,
    TypeError,
    OverflowError,
    RecursionError,
    OSError,
    EOFError,
    zlib.error,
)


def fetch_sessions(directory: Path, cutoff: date) -> dict[str, list]:
    """Best-effort recent sessions, newest first on the wire, ascending in storage."""
    from application.services.bist_share_universe import share_universe

    root = directory / "bist-intraday-v1"
    symbols = set(share_universe().symbols)
    cutoff = min(cutoff, last_day_for_history(None))
    dates = []
    for i in range(45):
        day = cutoff - timedelta(days=i)
        if session_calendar.day_type("BIST", day) in ("regular", "half"):
            dates.append(day)
        if len(dates) == SESSION_COUNT:
            break
    if not dates:
        return {}
    result = {}
    try:
        root.mkdir(mode=0o700, exist_ok=True, parents=True)
        for file in root.glob("session-????-??-??.json.gz"):
            try:
                old = date.fromisoformat(file.name[8:18])
            except ValueError:
                continue
            if old < dates[-1] and file.name == f"session-{old}.json.gz":
                file.unlink(missing_ok=True)
        deadline = time.monotonic() + 35
        failures = 0
        with httpx.Client(
            timeout=4, follow_redirects=False, headers={"Accept-Encoding": "identity"}
        ) as client:
            for day in dates:
                path = root / f"session-{day}.json.gz"
                bars = None
                if path.is_file():
                    try:
                        with path.open("rb") as stream:
                            bars = _parse(stream.read(MAX_BYTES + 1), day, symbols)
                    except _ERRORS:
                        logger.warning("Invalid cached intraday session %s", day)
                if not bars:
                    if failures >= 3 or time.monotonic() >= deadline:
                        continue
                    try:
                        data = _download(client, day, deadline)
                        if data is None:
                            continue
                        bars = _parse(data, day, symbols)
                        _store(path, data)
                        failures = 0
                    except _ERRORS:
                        failures += 1
                        logger.warning("Unavailable intraday session %s", day)
                        continue
                for symbol, entries in bars.items():
                    result.setdefault(symbol, [])[0:0] = entries
    except _ERRORS:
        logger.warning("Intraday session cache unavailable")
    return result


def aggregate(rows, period: str, *, observations_only=False) -> list[dict]:
    """Charts retain sparse periods. RSI requires all contiguous quarter-hours."""
    n = PERIODS[period]
    bars = []
    buckets = {}
    for row in rows:
        stamp = row[0]
        start = datetime.fromisoformat(stamp).astimezone(ISTANBUL)
        minute = (start.hour - 10) * 60 + start.minute
        if not bist_slot(start):
            continue
        bucket = start - timedelta(minutes=minute % (15 * n))
        buckets.setdefault(bucket, []).append(row)
    for bucket, group in buckets.items():
        # Inputs are validated and ordered. Never create a bar in an empty bucket.
        expected = min(n, (bist_regular_end(bucket.date()) - bucket) // timedelta(minutes=15))
        contiguous = len(group) == expected and all(
            datetime.fromisoformat(row[0]) == bucket + timedelta(minutes=15 * i)
            for i, row in enumerate(group)
        )
        complete = contiguous and expected == n
        if complete or observations_only:
            bars.append(
                {
                    **(
                        {}
                        if complete
                        else {"scheduled_short": True}
                        if contiguous
                        else {"incomplete": True}
                    ),
                    "time": group[0][0]
                    if complete
                    else bucket.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "open": group[0][1],
                    "high": max(x[2] for x in group),
                    "low": min(x[3] for x in group),
                    "close": group[-1][4],
                    "volume": None
                    if any(x[5] is None for x in group)
                    else sum(x[5] for x in group),
                }
            )
    return bars


@lru_cache(maxsize=1024)
def _slot(stamp):
    start = datetime.fromisoformat(stamp).astimezone(ISTANBUL)
    if not bist_slot(start):
        return None
    return start, (start.hour - 10) * 4 + start.minute // 15


def _completed_closes(rows):
    """Build only RSI inputs. A missing or duplicate slot invalidates its group."""
    days = {}
    for row in rows:
        location = _slot(row[0])
        if location is None:
            continue
        start, index = location
        day = start.date()
        if day not in days:
            days[day] = [None] * 32
        slots = days[day]
        slots[index] = (start, row[4]) if slots[index] is None else False
    for period, width in PERIODS.items():
        prices = []
        last = None
        for slots in days.values():
            for offset in range(0, 32, width):
                if all(slots[offset : offset + width]):
                    last = slots[offset][0]
                    prices.append(slots[offset + width - 1][1])
        yield period, width, prices, last


def project_intraday(rows: list, received: float) -> tuple[dict, dict]:
    from application.services.rsi_tracker import HISTORY_BARS, WilderRsi

    cells, short = {}, {}
    for period, width, prices, dt in _completed_closes(rows):
        if len(prices) < 15:
            short[period] = len(prices)
            continue
        prices = prices[-HISTORY_BARS:]
        state = WilderRsi(prices[0])
        for price in prices[1:-1]:
            state = state.add(price)
        value = state.value(prices[-1])
        if value is None:
            continue
        cells[period] = {
            "kind": "closed",
            "warmup_bars": len(prices),
            "warmup_short": len(prices) < 100,
            "source": ARCHIVE,
            "received_at": received,
            "value": value,
            "bar_time": dt.timestamp(),
            "bar_end": min(
                dt.timestamp() + 900 * width,
                bist_regular_end(dt.astimezone(ISTANBUL).date()).timestamp(),
            ),
            "date": dt.astimezone(ISTANBUL).date().isoformat(),
        }
    return cells, short
