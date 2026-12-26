"""Import the owner's dated daily CSV export locally. Never contact the export site."""

import csv
import io
import json
import os
import re
import sqlite3
import tempfile
import zipfile
import zlib
from contextlib import closing
from datetime import date
from pathlib import Path

FILE = "bist-user-ohlc-v1.sqlite3"


def _rows(stream, cutoff):
    reader = csv.reader(stream)
    header = next(reader)
    if header[:5] != ["time", "open", "high", "low", "close"]:
        raise ValueError("Unexpected daily OHLC header")
    volume = header.index("RAPT_VOLUME") if "RAPT_VOLUME" in header else None
    rows = []
    for line in reader:
        if len(line) != len(header):
            raise ValueError("Truncated export")
        day = date.fromisoformat(line[0])
        if day.isoformat() != line[0] or day.weekday() > 4 or day.year < 1986 or day > cutoff:
            raise ValueError("Invalid or unclosed date")
        if rows and line[0] <= rows[-1][0]:
            raise ValueError("Duplicate or unordered dates")
        o, h, low, c = map(float, line[1:5])
        v = float(line[volume]) if volume is not None and line[volume] else None
        if not 0 < low <= min(o, c) <= max(o, c) <= h < 1e10 or (
            v is not None and not 0 <= v < 1e17
        ):
            raise ValueError("Invalid daily bar")
        rows.append([line[0], o, h, low, c, v])
    if not rows:
        raise ValueError("Empty series")
    return rows


def build_seed(archive: Path, destination: Path, allowed: set[str], cutoff: date):
    """Stage sanitized records outside the code tree, without extracting ZIP paths."""
    counts = {}
    with (
        zipfile.ZipFile(archive) as source,
        tempfile.TemporaryDirectory(dir=destination.parent) as tmp,
    ):
        entries = source.infolist()
        if len(entries) > 2000 or sum(i.file_size for i in entries) > 2_100_000_000:
            raise ValueError("Archive too large")
        staged = Path(tmp) / FILE
        with closing(sqlite3.connect(staged)) as db, db:
            db.execute("CREATE TABLE daily(symbol TEXT PRIMARY KEY, bars BLOB NOT NULL)")
            for entry in entries:
                match = re.fullmatch(r"BISTMIXED_([A-Z0-9]{1,20}), 1D\.csv", entry.filename)
                if not match or entry.file_size > 32 * 1024 * 1024:
                    raise ValueError("Invalid entry")
                symbol = match.group(1)
                if symbol not in allowed:
                    continue
                if symbol in counts:
                    raise ValueError("Duplicate symbol")
                with io.TextIOWrapper(
                    source.open(entry), encoding="utf-8-sig", newline=""
                ) as stream:
                    rows = _rows(stream, cutoff)
                blob = zlib.compress(json.dumps(rows, separators=(",", ":")).encode(), 4)
                db.execute("INSERT INTO daily VALUES(?,?)", (symbol, blob))
                counts[symbol] = len(rows)
        if not counts:
            raise ValueError("No matching symbols")
        os.chmod(staged, 0o600)
        if destination.exists():
            raise FileExistsError(destination)
        os.replace(staged, destination)
    return counts


def read_bars(db, symbol):
    if db is None:
        return []
    record = db.execute("SELECT bars FROM daily WHERE symbol=?", (symbol,)).fetchone()
    if not record:
        return []
    return [
        dict(zip(("time", "open", "high", "low", "close", "volume"), r, strict=True))
        for r in json.loads(zlib.decompress(record[0]))
    ]


def join_history(history, recent, prior=None):
    """Keep owner OHLC authoritative and only append later raw closes at the same scale."""
    if not history:
        return recent
    boundary = history[-1]["time"]
    prior = prior or []
    if not recent or recent[-1]["time"] <= boundary:
        return prior if prior and prior[-1]["time"] > boundary else history
    # Compare only the most recent common session. Older vendor prices can
    # be intraday observations even for past dates in the same file.
    previous = prior if prior and prior[-1]["time"] > boundary else history
    old = {r["time"]: r["close"] for r in previous}
    match = next((r for r in reversed(recent) if r["time"] in old), None)
    if not match or abs(match["close"] / old[match["time"]] - 1) >= 0.001:
        return previous
    # Bridge any dates older than the rolling public archive and never
    # overwrite an exported date with a conflicting vendor observation.
    tail = {r["time"]: r for r in prior if r["time"] > boundary}
    tail.update({r["time"]: r for r in recent if r["time"] > boundary})
    return history + [tail[d] for d in sorted(tail)]
