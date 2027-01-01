"""Read only the public, timestamped OHLC arrays of Borsa Pano.

The transport is a JavaScript assignment. It is never executed. The quote
source can already lag the exchange. We still enforce our own release floor.
"""

import json
import math
import os
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

import httpx

from domain.market_providers import BIST_DELAY_SECONDS
from infrastructure.providers.exchange_calendar import ISTANBUL, bist_slot, session_calendar

URL = "https://raw.githubusercontent.com/ceude/borsa-pano/{}/history.js"
PREFIX = "window.STOCK_HISTORY="
MAX_BYTES = 40 * 1024 * 1024
# Public historical snapshots are optional. Only used on an initial import
# while the December sessions are in our rolling window.
WITNESSES = (
    ("2026-12-11", "71e6c069f7e524e1a68facca9dd683352c687821"),
    ("2026-12-18", "e4796dc33aeb3d8d9ac1ea79db2dd2bf9c88c7f7"),
)


def in_window(now):
    local = datetime.fromtimestamp(now, ISTANBUL)
    kind = session_calendar.day_type("BIST", local.date())
    return (
        kind in ("regular", "half")
        and 10 * 60 + 15
        <= local.hour * 60 + local.minute
        <= (14 if kind == "half" else 19) * 60 + 30
    )


def _objects(text):
    """Decode one symbol at a time rather than expanding all years into RAM."""
    raw = text.strip()
    if not raw.startswith(PREFIX + "{") or not raw.endswith("};"):
        raise ValueError("Unexpected data envelope")
    cursor = len(PREFIX) + 1
    decoder = json.JSONDecoder()
    seen = set()
    while cursor < len(raw) - 2:
        name, cursor = decoder.raw_decode(raw, cursor)
        if type(name) is not str or name in seen or len(seen) >= 2500 or raw[cursor] != ":":
            raise ValueError("Invalid symbol")
        seen.add(name)
        item, cursor = decoder.raw_decode(raw, cursor + 1)
        if not isinstance(item, dict) or raw[cursor] not in (",", "}"):
            raise ValueError("Invalid quote record")
        yield name, item
        if raw[cursor] == "}":
            break
        cursor += 1
    if cursor != len(raw) - 2:
        raise ValueError("Trailing content")


def daily_tail(data, prior, now, *, history=None, adjustments=None):
    """Only a later dated observation can witness the preceding day's close."""
    rows = data.get("d")
    if not isinstance(rows, list) or not 2 <= len(rows) <= 500:
        return []
    local_day = datetime.fromtimestamp(now, ISTANBUL).date().isoformat()
    parsed = {}
    last = ""
    for row in rows[-32:]:
        if not isinstance(row, list) or len(row) != 5:
            return []
        stamp, op, high, low, close = row
        if type(stamp) is not int or not 1_600_000_000 < stamp <= now or stamp % 86400:
            return []
        day = datetime.fromtimestamp(stamp, UTC).date()
        if day.isoformat() <= last or day.isoformat() > local_day:
            return []
        last = day.isoformat()
        if not all(type(x) in (float, int) and 0 < x < 1e10 for x in row[1:]):
            return []
        if not low <= min(op, close) <= max(op, close) <= high:
            return []
        parsed[last] = {
            "time": last,
            "open": op,
            "high": high,
            "low": low,
            "close": close,
            "volume": None,
        }
    base = prior["date"]
    prior_close = prior.get("last_price", {}).get("value")
    if (
        base not in parsed
        or not isinstance(prior_close, (int, float))
        or not 0 < prior_close < 1e10
    ):
        return []
    if abs(parsed[base]["close"] / prior_close - 1) >= 0.001:
        if history is None or adjustments is None:
            return []
        from infrastructure.providers.bist_user_history import overlap_factor

        factor = overlap_factor(history(), list(parsed.values()))
        if factor is None:
            adjustments["unverified"] = True
            return []
        adjustments["factor"] = factor
    from datetime import timedelta

    from infrastructure.providers.bist_cached_history import _close_timestamp

    result = []
    day = datetime.fromisoformat(base).date()
    for _ in range(31):
        day += timedelta(days=1)
        if day.isoformat() >= last:
            break
        kind = session_calendar.day_type("BIST", day)
        if kind == "closed":
            continue
        if kind not in ("regular", "half"):
            return []
        if day.isoformat() not in parsed:
            # Skip a single halted or zero-trade session rather than freezing later closes.
            continue
        if _close_timestamp(day) + BIST_DELAY_SECONDS > now:
            return []
        result.append(parsed[day.isoformat()])
    return result


def validated(
    text,
    allowed,
    now,
    pending=None,
    *,
    prior=None,
    tails=None,
    history=None,
    adjustments=None,
    warnings=None,
):
    for ticker, data in _objects(text):
        symbol = ticker.removesuffix(".IS")
        if not ticker.endswith(".IS") or symbol not in allowed:
            continue
        if prior and symbol in prior and tails is not None:
            scale = {}
            additions = daily_tail(
                data,
                prior[symbol],
                now,
                history=(lambda s=symbol: history(s))
                if history and adjustments is not None
                else None,
                adjustments=scale,
            )
            if warnings is not None and scale.get("unverified"):
                warnings.add(symbol)
            if scale.get("factor") is not None and adjustments is not None:
                adjustments[symbol] = scale["factor"]
                tails[symbol] = additions
            elif additions:
                tails[symbol] = additions
        bars = data.get("i")
        if not isinstance(bars, list) or len(bars) > 500:
            continue
        result = []
        for entry in bars:
            if not isinstance(entry, list) or len(entry) != 5:
                continue
            stamp, o, h, low, c = entry
            if type(stamp) is not int or stamp % 900 or stamp < 1_600_000_000 or stamp + 900 > now:
                continue
            if (
                not all(
                    type(v) in (float, int) and math.isfinite(v) and 0 < v < 1e10 for v in entry[1:]
                )
                or not low <= min(o, c) <= max(o, c) <= h
            ):
                continue
            dt = datetime.fromtimestamp(stamp, ISTANBUL)
            if not bist_slot(dt):
                continue
            iso = dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
            if result and iso <= result[-1][0]:
                raise ValueError("Unordered intraday data")
            row = [iso, o, h, low, c, None]
            eligible = stamp + 900 + BIST_DELAY_SECONDS
            if eligible > now:
                if pending is not None:
                    pending[(symbol, eligible)] = row
                continue
            result.append(row)
        if result:
            yield symbol, result


def download(directory: Path, revision, etag=None, *, metadata=None):
    headers = {"If-None-Match": etag} if etag else {}
    with httpx.stream(
        "GET", URL.format(revision), headers=headers, timeout=30, follow_redirects=False
    ) as res:
        if metadata is not None:
            metadata.update(
                status=res.status_code,
                headers_at=time.time(),
                last_modified=res.headers.get("last-modified"),
            )
        if res.status_code == 304:
            return None, etag
        res.raise_for_status()
        deadline = time.monotonic() + 75
        with tempfile.TemporaryFile(dir=directory) as target:
            for chunk in res.iter_bytes(chunk_size=65536):
                if target.tell() + len(chunk) > MAX_BYTES or time.monotonic() > deadline:
                    raise ValueError("Intraday feed exceeded download budget")
                target.write(chunk)
            if metadata is not None:
                metadata.update(received=time.time(), size=target.tell())
            target.seek(0)
            return target.read().decode("utf-8"), res.headers.get("etag")


def merge_factor(previous, incoming):
    """Detect a verified intraday split/dividend ratio on overlapping timestamps."""
    from statistics import median

    by_time = {r[0]: r[4] for r in previous if r[4] > 0}
    common_ratios = [
        row[4] / by_time[row[0]] for row in incoming if row[0] in by_time and row[4] > 0
    ]
    if len(common_ratios) < 5:
        return 1.0
    factor = median(common_ratios)
    if abs(factor - 1) >= 0.001 and max(abs(r / factor - 1) for r in common_ratios) < 0.002:
        return factor
    return 1.0


def merge(previous, incoming):
    factor = merge_factor(previous, incoming)
    combined = {}
    for old in previous:
        if factor != 1.0:
            vol = old[5] / factor if old[5] is not None and old[5] > 0 else old[5]
            combined[old[0]] = [old[0], *(v * factor for v in old[1:5]), vol]
        else:
            combined[old[0]] = list(old)
    for row in incoming:
        old = combined.get(row[0])
        # Keep a volume-bearing, independently archived final session on the same scale.
        if old is None or old[5] is None or row[5] is not None:
            combined[row[0]] = list(row)
    newest = sorted({key[:10] for key in combined})[-18:]
    return [combined[k] for k in sorted(combined) if k[:10] >= newest[0]] if newest else []


def store(path, prepared):
    """Atomic local checkpoint. Prices are separate from server session secrets."""
    with tempfile.TemporaryDirectory(dir=path.parent) as directory:
        target = Path(directory) / path.name
        with target.open("xb") as stream:
            for symbol, record in prepared.items():
                blob = record["packed"]
                meta = {k: v for k, v in record.items() if k != "packed"}
                stream.write(
                    json.dumps([symbol, meta, len(blob)], separators=(",", ":")).encode() + b"\n"
                )
                stream.write(blob)
        os.chmod(target, 0o600)
        os.replace(target, path)


def restore(path, now):
    records = {}
    if not path.is_file():
        return records
    with path.open("rb") as stream:
        while header := stream.readline(16384):
            symbol, meta, size = json.loads(header)
            if not 0 < size < 262144 or len(records) >= 1500:
                raise ValueError("Invalid stored session")
            packed = stream.read(size)
            if len(packed) != size:
                raise ValueError("Truncated session")
            if meta["end"] + BIST_DELAY_SECONDS <= now:
                records[symbol] = {**meta, "packed": packed}
    return records
