"""Private daily BIST projection from the published Labyrinth Momentum V2 snapshot.

Only dated OHLCV facts enter the projection. No upstream scripts, alerts, accounts
or credentials are used. Keep old market dates visible but out of current scans.
"""

import asyncio
import json
import logging
import os
import shutil
import sqlite3
import tempfile
import time
import zlib
from contextlib import closing
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

import httpx

from infrastructure.providers.bist_cached_history import DAILY_TIMEFRAMES, _close_timestamp
from infrastructure.providers.bist_daily import daily_bars, last_day_for_history
from infrastructure.providers.exchange_calendar import session_calendar

logger = logging.getLogger(__name__)
ARCHIVE = "bist_archive"
URL = "https://raw.githubusercontent.com/labyrinthmomenta/labyrinth-momentum-v2/main/data/labyrinth.db"
MAX_BYTES = 128 * 1024 * 1024
WEEK_ZERO = date(1970, 1, 5)
PERIODS = {tf: name for name, tf in DAILY_TIMEFRAMES.items()}
PERIODS["3mo"] = "3M"


def expected_session(now):
    day = last_day_for_history(None, datetime.fromtimestamp(now, UTC))
    while session_calendar.day_type("BIST", day) == "closed":
        day -= timedelta(days=1)
    return day.isoformat()


@lru_cache(maxsize=16384)
def _day(stamp):
    return date.fromisoformat(stamp)


def _key(day, unit):
    if unit == "W":
        return (day - WEEK_ZERO).days // 7
    return (day.year - 1970) * 12 + day.month - 1


def _groups(rows, period):
    step, unit = int(period[:-1]), period[-1]
    if period == "1D":
        return rows
    bars = []
    prior = None
    for i, row in enumerate(rows):
        group = (i if unit == "D" else _key(_day(row["time"]), unit)) // step
        if group != prior:
            bars.append(row.copy())
            prior = group
        else:
            bar = bars[-1]
            bar["close"] = row["close"]
            bar["high"] = max(bar["high"], row["high"])
            bar["low"] = min(bar["low"], row["low"])
            bar["volume"] += row["volume"]
        bars[-1]["end"] = row["time"]
    if bars:
        if unit == "D":
            partial = len(rows) % step != 0
        else:
            following = _day(rows[-1]["time"]) + timedelta(days=1)
            while session_calendar.day_type("BIST", following) == "closed":
                following += timedelta(days=1)
            partial = _key(following, unit) // step == prior
        if partial:
            bars.pop()
    return bars


def project(rows, received):
    from application.services.rsi_tracker import HISTORY_BARS, WilderRsi

    last = rows[-1]
    day = last["time"]
    cells, short = {}, {}
    for period in DAILY_TIMEFRAMES:
        bars = _groups(rows, period)
        if len(bars) < 15:
            short[period] = len(bars)
            continue
        prices = [r["close"] for r in bars[-HISTORY_BARS:]]
        state = WilderRsi(prices[0])
        for price in prices[1:-1]:
            state = state.add(price)
        value = state.value(prices[-1])
        if value is None:
            continue
        end = bars[-1]
        cells[period] = {
            "kind": "closed",
            "source": ARCHIVE,
            "received_at": received,
            "value": value,
            "bar_time": datetime.fromisoformat(end["time"]).replace(tzinfo=UTC).timestamp(),
            "bar_end": _close_timestamp(_day(end.get("end", end["time"]))),
        }
    change = (last["close"] / rows[-2]["close"] - 1) * 100 if len(rows) > 1 else None
    return {
        "cells": cells,
        "short": short,
        "date": day,
        "change_pct": change,
        "last_price": {
            "value": last["close"],
            "source_time": _close_timestamp(_day(day)),
            "received_at": received,
            "source": ARCHIVE,
            "kind": "closed",
        },
    }


def _open_readonly(path):
    location = quote(path.resolve().as_posix(), safe="/:")
    return sqlite3.connect(f"file:{location}?mode=ro&immutable=1", uri=True)


def inspect_source(path):
    """Restrict reads of a third-party SQLite file to two plain data tables."""
    db = _open_readonly(path)
    try:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA cache_size=-2048")
        db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 65536)
        deadline = time.monotonic() + 90
        db.set_progress_handler(lambda: int(time.monotonic() > deadline), 10000)
        for table in ("daily_prices", "security_identifiers"):
            schema = db.execute(
                "SELECT type,sql FROM sqlite_schema WHERE name=?", (table,)
            ).fetchone()
            if (
                not schema
                or schema[0] != "table"
                or not schema[1].upper().startswith("CREATE TABLE ")
            ):
                raise ValueError("Missing archive table")

        def allow(action, table, column, database, trigger):
            if action == sqlite3.SQLITE_SELECT or (
                action == sqlite3.SQLITE_READ
                and table in ("daily_prices", "security_identifiers")
                and database == "main"
                and not trigger
            ):
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY

        db.set_authorizer(allow)
        return db
    except BaseException:
        db.close()
        raise


def _series(db, security_id, cutoff):
    result = []
    for stamp, o, h, low, c, v, source in db.execute(
        "SELECT date,open,high,low,close,volume,source FROM daily_prices WHERE security_id=? AND date<=? ORDER BY date DESC LIMIT 5000",
        (security_id, cutoff.isoformat()),
    ):
        if (
            source not in {"Yahoo Finance", "BIST_THB"}
            or not isinstance(stamp, str)
            or _day(stamp).isoformat() != stamp
        ):
            raise ValueError("Invalid market data origin or date")
        if v == 0 or session_calendar.day_type("BIST", _day(stamp)) == "closed":
            continue
        result.append({"date": stamp, "open": o, "high": h, "low": low, "close": c, "volume": v})
    return daily_bars(reversed(result), "date", cutoff, len(result))


class BistArchive:
    source = ARCHIVE

    def __init__(self, path):
        self.path = Path(path).with_name("bist-daily-v1.sqlite3")
        self.records = {}
        self.etag = None
        self.latest = None

    def _read(self):
        return _open_readonly(self.path)

    def load(self):
        if not self.path.is_file():
            return
        with closing(self._read()) as db:
            records = {
                s: json.loads(row) for s, row in db.execute("SELECT symbol,summary FROM records")
            }
            etag = db.execute("SELECT etag FROM meta").fetchone()[0]
        self.latest = max((r["date"] for r in records.values()), default=None)
        self.records = records
        self.etag = etag

    def daily(self, symbol):
        if symbol not in self.records:
            return []
        with closing(self._read()) as db:
            row = db.execute("SELECT bars FROM records WHERE symbol=?", (symbol,)).fetchone()
        return json.loads(zlib.decompress(row[0])) if row else []

    async def candles(self, symbol, timeframe, limit, before=None):
        def read():
            result = _groups(self.daily(symbol), PERIODS[timeframe])
            if before is not None:
                cutoff = datetime.fromtimestamp((before - 1) / 1000, UTC).date().isoformat()
                result = [r for r in result if r["time"] <= cutoff]
            return result[-limit:]

        return await asyncio.to_thread(read)

    def install(self, source, etag, now, legacy=None):
        """Verify before replacing, preserving the previous generation on error."""
        from application.services.bist_share_universe import share_universe

        cutoff = _day(expected_session(now))
        catalog = set(share_universe().symbols)
        with (
            tempfile.TemporaryDirectory(dir=self.path.parent) as folder,
            closing(inspect_source(source)) as db,
        ):
            target = Path(folder) / "result.sqlite3"
            with closing(sqlite3.connect(target)) as output, output:
                output.execute(
                    "CREATE TABLE records(symbol TEXT PRIMARY KEY,summary TEXT,bars BLOB)"
                )
                output.execute("CREATE TABLE meta(etag TEXT)")
                output.execute("INSERT INTO meta VALUES(?)", (etag,))
                names = {}
                for key, symbol in db.execute(
                    "SELECT security_id,ticker FROM security_identifiers WHERE is_current=1 LIMIT 2000"
                ):
                    if symbol in catalog:
                        if symbol in names or type(key) is not int:
                            raise ValueError("Duplicate ticker")
                        names[symbol] = key
                days = []
                for symbol, key in names.items():
                    rows = _series(db, key, cutoff)
                    prior = self.records.get(symbol)
                    if prior and (not rows or rows[-1]["time"] < prior["date"]):
                        rows = self.daily(symbol)
                    if not rows:
                        continue
                    old = []
                    if prior:
                        old = self.daily(symbol)
                    elif legacy and symbol in legacy.records:
                        old, _ = legacy.read_daily(symbol)
                    if old and old[0]["time"] < rows[0]["time"]:
                        # Keep only a prefix of matching, unadjusted history.
                        overlap = {r["time"]: r["close"] for r in old[-500:]}
                        common = [r for r in rows if r["time"] in overlap]
                        if len(common) >= 5 and all(
                            abs(r["close"] / overlap[r["time"]] - 1) < 0.001 for r in common[-5:]
                        ):
                            rows = ([r for r in old if r["time"] < rows[0]["time"]] + rows)[-5000:]
                    summary = project(rows, now)
                    days.append(summary["date"])
                    output.execute(
                        "INSERT INTO records VALUES(?,?,?)",
                        (
                            symbol,
                            json.dumps(summary),
                            zlib.compress(json.dumps(rows, separators=(",", ":")).encode(), 1),
                        ),
                    )
                if (
                    len(days) < 600
                    or len(days) < len(self.records) - 3
                    or days.count(max(days)) < 550
                    or (self.latest and max(days) < self.latest)
                ):
                    raise ValueError("Partial or regressed BIST archive")
            os.chmod(target, 0o600)
            os.replace(target, self.path)
        self.load()

    def update(self, legacy):
        if self.latest == expected_session(time.time()):
            return
        if shutil.disk_usage(self.path.parent).free < 850 * 1024 * 1024:
            return
        headers = {"If-None-Match": self.etag} if self.etag else {}
        with tempfile.TemporaryDirectory(dir=self.path.parent) as folder:
            path = Path(folder) / "daily.sqlite3"
            with httpx.stream(
                "GET", URL, headers=headers, timeout=40, follow_redirects=False
            ) as response:
                if response.status_code == 304:
                    return
                response.raise_for_status()
                with path.open("xb") as dest:
                    for block in response.iter_bytes(chunk_size=65536):
                        if dest.tell() + len(block) > MAX_BYTES:
                            raise ValueError("BIST archive too large")
                        dest.write(block)
            self.install(path, response.headers.get("etag"), time.time(), legacy)

    async def poll(self, legacy):
        while True:
            try:
                await asyncio.to_thread(self.update, legacy)
            except (
                ValueError,
                KeyError,
                TypeError,
                OSError,
                sqlite3.Error,
                httpx.HTTPError,
                OverflowError,
                zlib.error,
            ):
                logger.warning(
                    "BIST archive refresh failed; retaining prior publication", exc_info=True
                )
            await asyncio.sleep(10800 if self.latest != expected_session(time.time()) else 900)

    def quotes(self, symbols, now):
        expected = expected_session(now)
        result = []
        for symbol in symbols:
            key = symbol.upper().removesuffix(".IS")
            row = self.records.get(key)
            if row:
                price = row["last_price"]
                result.append(
                    {
                        "symbol": symbol.upper(),
                        "shortName": key,
                        "regularMarketPrice": price["value"],
                        "regularMarketChangePercent": row["change_pct"],
                        "source": ARCHIVE,
                        "state": "stale",
                        "message": ("Gün sonu" if row["date"] == expected else "Eski kapanış")
                        + " · "
                        + row["date"],
                        "provider_time": datetime.fromtimestamp(
                            price["source_time"], UTC
                        ).isoformat(),
                        "received_at": datetime.fromtimestamp(
                            price["received_at"], UTC
                        ).isoformat(),
                    }
                )
        return result

    def current(self, now):
        day = expected_session(now)
        return {s: r for s, r in self.records.items() if r["date"] == day}

    def ranking(self, periods, now):
        return {
            (s, p): point["value"]
            for s, r in self.current(now).items()
            for p, point in r["cells"].items()
            if p in periods
        }

    def enrich(self, snapshot):
        now = snapshot["observed_at"]
        if not self.records:
            return
        expected = expected_session(now)
        snapshot["archive_date"] = self.latest
        snapshot["archive_current"] = self.latest == expected
        snapshot["closed_source"] = ARCHIVE
        for symbol, row in snapshot["rows"].items():
            saved = self.records.get(symbol)
            if not saved:
                for cell in row["cells"].values():
                    if cell["value"] is None and not cell.get("last"):
                        cell.update(status="unavailable", closed_source="bist_no_trade")
                continue
            row["archive_date"] = saved["date"]
            row["archive_current"] = saved["date"] == expected
            if (
                not row.get("last_price")
                or saved["last_price"]["source_time"] >= row["last_price"]["source_time"]
            ):
                row["last_price"] = saved["last_price"]
                row["change_pct"] = saved["change_pct"]
            for p, cell in row["cells"].items():
                if cell["value"] is not None:
                    continue
                if p not in DAILY_TIMEFRAMES and not cell.get("last"):
                    cell.update(status="unavailable", closed_source="bist_daily_only")
                if point := saved["cells"].get(p):
                    cell["last"] = {**point, "current": saved["date"] == expected}
                elif p in saved["short"] and not cell.get("last"):
                    cell.update(
                        closed_status="insufficient",
                        closed_source=ARCHIVE,
                        closed_bars=saved["short"][p],
                        status="insufficient",
                    )
