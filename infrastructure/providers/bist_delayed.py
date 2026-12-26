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
from infrastructure.providers.exchange_calendar import ISTANBUL, session_calendar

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


def validated(text, allowed, now, pending=None):
    for ticker, data in _objects(text):
        symbol = ticker.removesuffix(".IS")
        if not ticker.endswith(".IS") or symbol not in allowed:
            continue
        bars = data.get("i")
        if not isinstance(bars, list) or len(bars) > 500:
            continue
        result = []
        for entry in bars:
            if not isinstance(entry, list) or len(entry) != 5:
                continue
            stamp, o, h, low, c = entry
            if type(stamp) is not int or stamp % 900 or stamp < 1_600_000_000 or stamp > now:
                continue
            if (
                not all(
                    type(v) in (float, int) and math.isfinite(v) and 0 < v < 1e10 for v in entry[1:]
                )
                or not low <= min(o, c) <= max(o, c) <= h
            ):
                continue
            dt = datetime.fromtimestamp(stamp, ISTANBUL)
            kind = session_calendar.day_type("BIST", dt.date())
            if kind not in ("regular", "half") or not 10 <= dt.hour < (
                13 if kind == "half" else 18
            ):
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


def download(directory: Path, revision, etag=None):
    headers = {"If-None-Match": etag} if etag else {}
    with httpx.stream(
        "GET", URL.format(revision), headers=headers, timeout=30, follow_redirects=False
    ) as res:
        if res.status_code == 304:
            return None, etag
        res.raise_for_status()
        deadline = time.monotonic() + 75
        with tempfile.TemporaryFile(dir=directory) as target:
            for chunk in res.iter_bytes(chunk_size=65536):
                if target.tell() + len(chunk) > MAX_BYTES or time.monotonic() > deadline:
                    raise ValueError("Intraday feed exceeded download budget")
                target.write(chunk)
            target.seek(0)
            return target.read().decode("utf-8"), res.headers.get("etag")


def merge(previous, incoming):
    combined = {r[0]: r for r in previous}
    for row in incoming:
        old = combined.get(row[0])
        # Keep a volume-bearing, independently archived final session.
        if old is None or old[5] is None or row[5] is not None:
            combined[row[0]] = row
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
