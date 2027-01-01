"""Private daily BIST projection from the published Labyrinth Momentum V2 snapshot.

Only dated OHLCV facts enter the projection. No upstream scripts, alerts, accounts
or credentials are used. Keep old market dates visible but out of current scans.
"""

import asyncio
import csv
import hashlib
import json
import logging
import os
import shutil
import sqlite3
import tempfile
import threading
import time
import zlib
from contextlib import closing, nullcontext
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

import httpx

from infrastructure.market_metrics import measure
from infrastructure.providers import bist_delayed
from infrastructure.providers.bist_cached_history import DAILY_TIMEFRAMES, _close_timestamp
from infrastructure.providers.bist_daily import daily_bars, last_day_for_history
from infrastructure.providers.bist_user_history import FILE, join_history, read_bars, scaled_history
from infrastructure.providers.exchange_calendar import (
    ISTANBUL,
    bist_fresh,
    bist_slot,
    session_calendar,
)

logger = logging.getLogger(__name__)
ARCHIVE = "bist_archive"
INTRADAY = "bist_intraday_archive"
FAST_PERIODS = ("15m", "30m", "1h", "2h", "4h")
HISTORICAL = "bist_historical_trades"
URL = "https://raw.githubusercontent.com/labyrinthmomenta/labyrinth-momentum-v2/main/data/labyrinth.db"
MAX_BYTES = 128 * 1024 * 1024
PERIODS = {tf: name for name, tf in DAILY_TIMEFRAMES.items()}
PERIODS["3mo"] = "3M"
CALC_VERSION = "bist-session-v4"


def expected_session(now):
    day = last_day_for_history(None, datetime.fromtimestamp(now, UTC))
    while session_calendar.day_type("BIST", day) == "closed":
        day -= timedelta(days=1)
    return day.isoformat()


BIST_CORPORATE_ACTION_GAP = 0.12


def unverified_corporate_action(record, session, warnings=(), symbol=""):
    """Detect unadjusted split/dividend scale breaks exceeding BIST's ±10% daily band."""
    if not record:
        return False
    if record.get("adjustment_unverified") or symbol in warnings:
        return True
    if (
        not session
        or "end" not in session
        or record.get("date") != expected_session(session["end"])
    ):
        return False
    prior_close = record.get("last_price", {}).get("value")
    today_open = session.get("today", {}).get("open")
    if (
        not isinstance(prior_close, (int, float))
        or not isinstance(today_open, (int, float))
        or prior_close <= 0
        or today_open <= 0
    ):
        return False
    return abs(today_open / prior_close - 1) > BIST_CORPORATE_ACTION_GAP


@lru_cache(maxsize=16384)
def _day(stamp):
    return date.fromisoformat(stamp)


@lru_cache(maxsize=65536)
def _key(day, unit):
    if unit == "W":
        # Weeks belong to the year of their Monday. Restart the count
        # at each first Monday, including years with a 53rd Monday.
        monday = day - timedelta(days=day.weekday())
        return monday.year, (monday - date(monday.year, 1, 1)).days // 7
    return day.year, day.month - 1


@lru_cache(maxsize=16)
def _session_indices(year):
    """Known cash days keep their ordinal even when a stock did not trade."""
    day = date(year, 1, 1)
    result = {}
    while day.year == year:
        kind = session_calendar.day_type("BIST", day)
        if kind == "unknown":
            return {}
        if kind in ("regular", "half"):
            result[day] = len(result)
        day += timedelta(days=1)
    return result


def period_keys(days, period, *, crypto=False):
    """Calendar groups shared by the full archive and strategy data frames."""
    step, unit = int(period[:-1]), period[-1]
    year = None
    for index, day in enumerate(days):
        if unit == "D":
            if day.year != year:
                year = day.year
                start = index
                indices = {} if crypto else _session_indices(year)
            offset = (day - date(year, 1, 1)).days if crypto else indices.get(day, index - start)
        else:
            year, offset = _key(day, unit)
        yield year, offset // step


def _groups(rows, period, *, include_partial=False):
    if period == "1D":
        return [row.copy() for row in rows if include_partial or not row.get("forming")]
    bars = []
    prior = None
    days = [_day(r["time"]) for r in rows]
    keys = list(period_keys(days, period))
    for i, (row, group) in enumerate(zip(rows, keys, strict=True)):
        missing = (
            i > 0
            and bool(_session_indices(days[i - 1].year))
            and bool(_session_indices(days[i].year))
            and _next_day(days[i - 1]) < days[i]
        )
        if group != prior:
            if missing and bars:
                # Only mark the previous bucket incomplete when a missed session belonged to it,
                # and mark the new bucket incomplete only if a missed session fell inside it.
                missed_first = _next_day(days[i - 1])
                first_key = next(period_keys([missed_first], period))
                if first_key == prior:
                    bars[-1]["incomplete"] = True
                prev_open = days[i] - timedelta(days=1)
                while session_calendar.day_type("BIST", prev_open) == "closed":
                    prev_open -= timedelta(days=1)
                last_key = next(period_keys([prev_open], period))
                new_incomplete = prev_open > days[i - 1] and last_key == group
            else:
                new_incomplete = False
            bars.append(row.copy())
            if new_incomplete:
                bars[-1]["incomplete"] = True
            prior = group
        else:
            bar = bars[-1]
            bar["close"] = row["close"]
            bar["high"] = max(bar["high"], row["high"])
            bar["low"] = min(bar["low"], row["low"])
            bar["volume"] = (
                None
                if bar["volume"] is None or row["volume"] is None
                else bar["volume"] + row["volume"]
            )
            if missing:
                bar["incomplete"] = True
        bars[-1]["end"] = row["time"]
        if row.get("forming"):
            bars[-1]["forming"] = True
    if bars:
        following = _next_day(days[-1])
        partial = next_group(days, following, period) == prior
        if partial or bars[-1].get("forming"):
            if include_partial:
                bars[-1]["forming"] = True
            else:
                bars.pop()
    return bars


@lru_cache(maxsize=16384)
def _next_day(day):
    day += timedelta(days=1)
    while session_calendar.day_type("BIST", day) == "closed":
        day += timedelta(days=1)
    return day


def next_group(days, following, period):
    if period.endswith("D"):
        if (offset := _session_indices(following.year).get(following)) is not None:
            return following.year, offset // int(period[:-1])
        count = 0
        for d in reversed(days):
            if d.year != following.year:
                break
            count += 1
        return following.year, count // int(period[:-1])
    year, offset = _key(following, period[-1])
    return year, offset // int(period[:-1])


def _closed_ranges(days, period):
    start = 0
    prior = None
    for i, group in enumerate(period_keys(days, period)):
        if prior is not None and group != prior:
            yield start, i - 1
            start = i
        prior = group
    if next_group(days, _next_day(days[-1]), period) != prior:
        yield start, len(days) - 1


def project(rows, received):
    from application.services.custom_indicators.core import pine_rsi
    from application.services.rsi_tracker import WilderRsi

    last = rows[-1]
    day = last["time"]
    days = [_day(row["time"]) for row in rows]
    last_gap = max(
        (
            i
            for i in range(1, len(days))
            if _session_indices(days[i - 1].year)
            and _session_indices(days[i].year)
            and _next_day(days[i - 1]) < days[i]
        ),
        default=0,
    )
    cells, short, seeds = {}, {}, {}
    for period in DAILY_TIMEFRAMES:
        state = None
        count = 0
        for opening, end in _closed_ranges(days, period):
            first_time = rows[opening]["time"]
            price = rows[end]["close"]
            state = state.add(price) if state else WilderRsi(price)
            count += 1
        if state:
            seeds[period] = [
                state.last,
                state.count,
                state.gain,
                state.loss,
                count,
                rows[end + 1]["time"] if end + 1 < len(rows) else None,
            ]
        if count < 15:
            short[period] = count
            continue
        value = pine_rsi(state.gain, state.loss)
        if value is None:
            continue
        cells[period] = {
            "kind": "closed",
            "source": ARCHIVE,
            "received_at": received,
            "value": value,
            "warmup_bars": count,
            "warmup_short": count < 100,
            "bar_time": datetime.fromisoformat(first_time).replace(tzinfo=UTC).timestamp(),
            "bar_end": _close_timestamp(days[end]),
        }
    change = (last["close"] / rows[-2]["close"] - 1) * 100 if len(rows) > 1 else None
    return {
        "calculation_version": CALC_VERSION,
        "history_gap": rows[last_gap]["time"] if last_gap else None,
        "volume": last.get("volume"),
        "rsi_seeds": seeds,
        "data_epoch": hashlib.sha256(
            CALC_VERSION.encode() + json.dumps(rows, separators=(",", ":")).encode()
        ).hexdigest(),
        "strip": {
            "regularMarketDayLow": last["low"],
            "regularMarketDayHigh": last["high"],
            "history": [r["close"] for r in rows[-24:]],
        },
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
        deadline = time.monotonic() + 600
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
        if (v is not None and v < 0) or session_calendar.day_type("BIST", _day(stamp)) == "closed":
            continue
        result.append(
            {
                "date": stamp,
                "open": o,
                "high": h,
                "low": low,
                "close": c,
                "volume": 0 if v is None else v,
            }
        )
    return daily_bars(reversed(result), "date", cutoff, len(result))


def historical_trades():
    """Only used where modern daily history has no trades. See data/BIST_ARCHIVES.md."""
    records = {}
    path = Path(__file__).resolve().parents[2] / "data" / "bist_historical_trades.csv"
    with path.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            if row["symbol"] not in {"ISATR", "ISKUR", "UMPAS"} or float(row["volume"]) <= 0:
                raise ValueError("Invalid historical trade")
            records.setdefault(row["symbol"], []).append(row)
    return {
        s: daily_bars(rows, "date", date(2021, 12, 31), len(rows)) for s, rows in records.items()
    }


class BistArchive:
    source = ARCHIVE

    def __init__(self, path):
        self.generation = 0
        # Internal study checkpoints do not invalidate every visible table.
        self.market_generation = 0
        self._daily_inputs = set()
        self._session_inputs = set()
        self._pending_received = {}
        self._publication = threading.RLock()
        self.path = Path(path).with_name("bist-daily-v2.sqlite3")
        self.seed = self.path.with_name(FILE)
        self.records = {}
        self.intraday = {}
        self.session_path = self.path.with_name("bist-sessions-v2.bin")
        self.session_etag = None
        self.feed_metadata = {}
        self.pending_bars = {}
        self.session_refresh = 0.0
        self.session_bootstrap = True
        self.daily_tails = {}
        self._pending_studies = {}
        self.adjustment_warnings = set()
        self.etag = None
        self.latest = None

    def _read(self):
        location = quote(self.path.resolve().as_posix(), safe="/:")
        return sqlite3.connect(f"file:{location}?mode=ro", uri=True)

    def load(self):
        if not self.path.is_file():
            return
        with self._publication, closing(self._read()) as db:
            records = {
                s: json.loads(row) for s, row in db.execute("SELECT symbol,summary FROM records")
            }
            etag = db.execute("SELECT etag FROM meta").fetchone()[0]
        self._daily_inputs = {
            v
            for r in records.values()
            for v in r.get("inputs", ("labyrinth", "local", "historical", "pano", "yahoo"))
        }
        self.latest = max((r["date"] for r in records.values()), default=None)
        self.records = records
        self.etag = etag if records else None
        self.generation += 1
        self.market_generation += 1

    def daily(self, symbol):
        if symbol not in self.records:
            return []
        with self._publication, closing(self._read()) as db:
            row = db.execute("SELECT bars FROM records WHERE symbol=?", (symbol,)).fetchone()
        return json.loads(zlib.decompress(row[0])) if row else []

    async def candles(self, symbol, timeframe, limit, before=None):
        def read():
            if timeframe in FAST_PERIODS:
                from infrastructure.providers.bist_intraday_archive import aggregate

                record = self.intraday.get(symbol)
                if not record:
                    return []
                bars = aggregate(
                    json.loads(zlib.decompress(record["packed"])),
                    timeframe,
                    observations_only=True,
                )
                if before is not None:
                    bars = [
                        r
                        for r in bars
                        if datetime.fromisoformat(r["time"]).timestamp() * 1000 < before
                    ]
                return bars[-limit:]
            daily = self.daily(symbol)
            session = self.active(symbol, time.time())
            if (
                session
                and daily
                and session["date"] > daily[-1]["time"]
                and not unverified_corporate_action(
                    self.records.get(symbol), session, self.adjustment_warnings, symbol
                )
            ):
                daily.append({**session["today"], "forming": True})
            result = _groups(daily, PERIODS[timeframe], include_partial=True)
            if before is not None:
                cutoff = datetime.fromtimestamp((before - 1) / 1000, UTC).date().isoformat()
                result = [r for r in result if r["time"] <= cutoff]
            return result[-limit:]

        return await asyncio.to_thread(read)

    def install(self, source, etag, now, legacy=None):
        """Verify before replacing, preserving the previous generation on error."""
        from application.services.bist_share_universe import share_universe

        inputs = {"labyrinth"} | self._daily_inputs
        use_seed = self.seed.is_file()
        if use_seed:
            inputs.add("local")
        cutoff = _day(expected_session(now))
        catalog = set(share_universe().symbols)
        with (
            tempfile.TemporaryDirectory(dir=self.path.parent) as folder,
            closing(inspect_source(source)) as db,
            closing(_open_readonly(self.seed)) if use_seed else nullcontext() as seed,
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
                historical = historical_trades()
                for symbol in historical.keys() & catalog:
                    names.setdefault(symbol, None)
                if seed is not None:
                    for (symbol,) in seed.execute("SELECT symbol FROM daily"):
                        if symbol in catalog:
                            names.setdefault(symbol, None)
                days = []
                intraday_scales = {}
                for symbol, key in names.items():
                    origins = set(inputs)
                    rows = _series(db, key, cutoff) if key is not None else []
                    prior = self.records.get(symbol)
                    history = read_bars(seed, symbol)
                    if history and history[-1]["time"] > cutoff.isoformat():
                        raise ValueError("Future daily history")
                    prior_factor = (prior or {}).get("adjustment_factor", 1.0)
                    metadata = {"adjustment_factor": prior_factor}
                    if history:
                        rows = join_history(
                            history, rows, self.daily(symbol) if prior else None, metadata=metadata
                        )
                    if prior and (not rows or rows[-1]["time"] < prior["date"]):
                        rows = self.daily(symbol)
                    if not rows:
                        rows = historical.get(symbol, [])
                        origins.add("historical")
                    if not rows:
                        continue
                    old = []
                    if prior and not history:
                        old = self.daily(symbol)
                    elif not history and legacy and symbol in legacy.records:
                        old, _ = legacy.read_daily(symbol)
                        origins.add("yahoo")
                    if old and old[0]["time"] < rows[0]["time"]:
                        from infrastructure.providers.bist_user_history import overlap_factor

                        factor = overlap_factor(old[-500:], rows)
                        if factor is not None:
                            prefix = scaled_history(old, factor)
                            rows = [r for r in prefix if r["time"] < rows[0]["time"]] + rows
                            metadata["adjustment_factor"] = prior_factor * factor
                    elif prior and not history and rows:
                        from infrastructure.providers.bist_user_history import overlap_factor

                        factor = overlap_factor(self.daily(symbol)[-32:], rows)
                        if factor is not None and abs(factor - 1) >= 0.001:
                            metadata["adjustment_factor"] = prior_factor * factor
                    step_factor = metadata["adjustment_factor"] / prior_factor
                    if abs(step_factor - 1) >= 0.001:
                        intraday_scales[symbol] = (
                            prior["date"] if prior else rows[-1]["time"],
                            step_factor,
                        )
                    with measure("bist.daily.project", count=len(rows)):
                        summary = project(rows, now)
                    summary["inputs"] = sorted(origins)
                    if (
                        history
                        or metadata["adjustment_factor"] != 1.0
                        or metadata.get("adjustment_unverified")
                    ):
                        summary.update(metadata)
                    if history:
                        summary["csv_through"] = history[-1]["time"]
                    if symbol in historical and summary["date"] <= "2021-12-31":
                        summary["last_price"]["source"] = HISTORICAL
                        for cell in summary["cells"].values():
                            cell["source"] = HISTORICAL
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
            with self._publication:
                os.replace(target, self.path)
                self.load()
                if intraday_scales:
                    self._rescale_intraday(intraday_scales, now)
                    self.adjustment_warnings.difference_update(intraday_scales)

    def update(self, legacy):
        if (
            self.latest == expected_session(time.time())
            and not self.adjustment_warnings
            and not any(
                row.get("supplement") or row.get("adjustment_unverified")
                for row in self.records.values()
            )
        ):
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

    def extend_daily(self, tails, now):
        """Atomically fill only verified missing dates. Keep the user's seed untouched."""
        if (
            not tails
            or not self.path.exists()
            or shutil.disk_usage(self.path.parent).free < 850 * 1024 * 1024
        ):
            return
        changes = []
        scaled_symbols = set()
        intraday_scales = {}
        for symbol, (base, tail, *revision) in tails.items():
            record = self.records.get(symbol)
            if not record or record["date"] != base:
                continue
            factor, epoch = revision or (1, record.get("data_epoch"))
            if not tail and abs(factor - 1) < 1e-9:
                continue
            if epoch != record.get("data_epoch"):
                continue
            rows = scaled_history(self.daily(symbol), factor)
            if not rows or rows[-1]["time"] != base or (tail and tail[0]["time"] <= base):
                continue
            rows.extend(tail)
            summary = project(rows, now)
            summary["inputs"] = sorted(set(record.get("inputs", ["labyrinth"])) | {"pano"})
            summary["adjustment_factor"] = record.get("adjustment_factor", 1) * factor
            summary["supplement"] = "bist_delayed"
            if "csv_through" in record:
                summary["csv_through"] = record["csv_through"]
            scaled_symbols.add(symbol)
            if abs(factor - 1) >= 0.001:
                intraday_scales[symbol] = (base, factor)
            changes.append(
                (
                    json.dumps(summary),
                    zlib.compress(json.dumps(rows, separators=(",", ":")).encode(), 1),
                    symbol,
                )
            )
        if not changes:
            return
        # Only this archive's local connections may coexist with replacement.
        # Close the final WAL handle before allowing another generation to install.
        with self._publication:
            with closing(sqlite3.connect(self.path)) as db, db:
                db.execute("PRAGMA journal_mode=WAL")
                db.executemany("UPDATE records SET summary=?,bars=? WHERE symbol=?", changes)
            self.load()
            if intraday_scales:
                self._rescale_intraday(intraday_scales, now)
            self.adjustment_warnings.difference_update(scaled_symbols)

    def _rescale_intraday(self, scales, now):
        """Retroactively rescale cached 15m sessions on verified splits or dividends."""
        from infrastructure.providers.bist_intraday_archive import project_intraday

        prepared = dict(self.intraday)
        changed = False
        for symbol, (through_date, factor) in scales.items():
            record = prepared.get(symbol)
            if not record or "packed" not in record or abs(factor - 1) < 0.001:
                continue
            target_factor = self.records.get(symbol, {}).get("adjustment_factor", 1.0)
            session_factor = record.get("adjustment_factor", 1.0)
            if abs(session_factor / target_factor - 1) < 0.002:
                continue
            old = json.loads(zlib.decompress(record["packed"]))
            base_rows = [r for r in old if r[0][:10] == through_date]
            daily_close = self.records.get(symbol, {}).get("last_price", {}).get("value")
            if (
                base_rows
                and self.records.get(symbol, {}).get("date") == through_date
                and isinstance(daily_close, (int, float))
                and daily_close > 0
                and abs(base_rows[-1][4] / daily_close - 1) < 0.05
            ):
                prepared[symbol] = {**record, "adjustment_factor": target_factor}
                changed = True
                continue
            updated = []
            touched = False
            for r in old:
                if r[0][:10] <= through_date:
                    vol = r[5] / factor if r[5] is not None and r[5] > 0 else r[5]
                    updated.append([r[0], *(v * factor for v in r[1:5]), vol])
                    touched = True
                else:
                    updated.append(r)
            if not touched:
                continue
            received_complete = record.get("received_complete", record["received"])
            cells, short = project_intraday(updated, received_complete)
            packed = zlib.compress(json.dumps(updated, separators=(",", ":")).encode(), 1)
            day = record["date"]
            latest = [r for r in updated[-32:] if r[0][:10] == day]
            today = (
                {
                    "time": day,
                    "open": latest[0][1],
                    "high": max(r[2] for r in latest),
                    "low": min(r[3] for r in latest),
                    "close": latest[-1][4],
                    "volume": None,
                }
                if latest
                else record["today"]
            )
            prepared[symbol] = {
                **record,
                "cells": cells,
                "short": short,
                "today": today,
                "history": [r[4] for r in latest] if latest else record.get("history", []),
                "adjustment_factor": target_factor,
                "revision": record.get("revision", 0) + 1,
                "data_epoch": hashlib.sha256(packed).hexdigest(),
                "packed": packed,
            }
            changed = True
        if changed:
            bist_delayed.store(self.session_path, prepared)
            self.intraday = prepared
            self.generation += 1
            self.market_generation += 1

    def publish_summaries(self, original, changes, *, studies_only=False):
        """Update computed summaries only, never change the source bars."""
        with self._publication:
            if original is not self.records or not changes:
                return
            if self.path.is_file():
                with closing(sqlite3.connect(self.path)) as db, db:
                    db.executemany(
                        "UPDATE records SET summary=? WHERE symbol=?",
                        [(json.dumps(record), symbol) for symbol, record in changes.items()],
                    )
            self.records = {**original, **changes}
            if not studies_only:
                self.generation += 1

    def stage_study(self, symbol, epoch, key, payload):
        with self._publication:
            pending = self._pending_studies.setdefault(symbol, {})
            if len(pending) < 8 and len(payload) <= 32768:
                pending[key] = (epoch, payload)

    def flush_studies(self):
        """Only numeric seeds, never alarm baselines or delivery state."""
        with self._publication:
            pending, self._pending_studies = self._pending_studies, {}
            changes = {}
            for symbol, items in pending.items():
                record = self.records.get(symbol, {})
                valid = {
                    key: value
                    for key, (epoch, value) in items.items()
                    if epoch == record.get("data_epoch")
                }
                if valid:
                    saved = {**record.get("study_seeds", {}), **valid}
                    changes[symbol] = {**record, "study_seeds": dict(list(saved.items())[-8:])}
            self.publish_summaries(self.records, changes, studies_only=True)

    def load_sessions(self):
        sessions = bist_delayed.restore(self.session_path, time.time())
        self.intraday = {
            s: r
            for s, r in sessions.items()
            if bist_slot(datetime.fromtimestamp(r["end"] - 900, ISTANBUL))
        }
        self._session_inputs = {
            v for r in self.intraday.values() for v in r.get("inputs", ("pano", "bist_veri"))
        }
        self.generation += 1
        self.market_generation += 1

    def active(self, symbol, now):
        record = self.intraday.get(symbol)
        if not bist_fresh(record, now):
            return None
        if (
            record["date"] <= self.records.get(symbol, {}).get("date", "")
            or record["end"] + 900 > now
        ):
            return None
        return record

    def install_sessions(self, sessions, now, *, delayed=False, received=None):
        from application.services.bist_share_universe import share_universe
        from infrastructure.providers.bist_intraday_archive import project_intraday

        inputs = self._session_inputs | ({"pano"} if delayed else {"bist_veri"})
        allowed = set(share_universe().symbols)
        prepared = dict(self.intraday)
        changed = False
        for symbol, rows in sessions if delayed else sessions.items():
            if symbol not in allowed or not rows:
                continue
            previous = prepared.get(symbol)
            revision = previous.get("revision", 0) if previous else 0
            session_factor = (
                previous.get("adjustment_factor", 1.0)
                if previous
                else self.records.get(symbol, {}).get("adjustment_factor", 1.0)
            )
            if previous:
                old = json.loads(zlib.decompress(previous["packed"]))
                m_factor = bist_delayed.merge_factor(old, rows)
                rows = bist_delayed.merge(old, rows)
                if rows == old:
                    continue
                if m_factor != 1.0:
                    session_factor *= m_factor
                prior_by_time = {r[0]: r[1:5] for r in old}
                if any(r[0] <= old[-1][0] and prior_by_time.get(r[0]) != r[1:5] for r in rows):
                    revision += 1
            rows = [r for r in rows if bist_slot(datetime.fromisoformat(r[0]))]
            if not rows:
                continue
            day = rows[-1][0][:10]
            end = datetime.fromisoformat(rows[-1][0]).timestamp() + 900
            if end + 900 > now:
                continue
            if not delayed and day > expected_session(now) and not previous:
                continue
            received_complete = (
                self._pending_received.get((symbol, end + 900), now)
                if received is None
                else received
            )
            with measure("bist.session.project", count=len(rows)):
                cells, short = project_intraday(rows, received_complete)
            packed = zlib.compress(json.dumps(rows, separators=(",", ":")).encode(), 1)
            latest = [r for r in rows[-32:] if r[0][:10] == day]
            arrivals = (previous or {}).get("arrivals", {})
            arrivals = {
                r[0]: arrivals.get(
                    r[0],
                    [
                        self._pending_received.get(
                            (symbol, datetime.fromisoformat(r[0]).timestamp() + 1800),
                            received_complete,
                        ),
                        now,
                    ],
                )
                for r in latest[-4:]
            }
            today = {
                "time": day,
                "open": latest[0][1],
                "high": max(r[2] for r in latest),
                "low": min(r[3] for r in latest),
                "close": latest[-1][4],
                "volume": None,
            }
            changed = True
            prepared[symbol] = {
                "cells": cells,
                "short": short,
                "date": day,
                "count": len(rows),
                "today": today,
                "history": [r[4] for r in latest],
                "end": end,
                "received": now,
                "received_complete": received_complete,
                "arrivals": arrivals,
                "adjustment_factor": session_factor,
                "revision": revision,
                "eligible": end + 900,
                "inputs": sorted(inputs),
                "source": "bist_delayed" if delayed else INTRADAY,
                "calculation_version": CALC_VERSION,
                "data_epoch": hashlib.sha256(packed).hexdigest(),
                "packed": packed,
            }
        if changed:
            with measure("bist.session.store", count=len(prepared)):
                bist_delayed.store(self.session_path, prepared)
            self._session_inputs = inputs
            self.intraday = prepared
            self.generation += 1
            self.market_generation += 1

    def refresh_feed(self, revision, now):
        from application.services.bist_share_universe import share_universe

        self.feed_metadata = {"request_at": time.time()}
        with measure("bist.feed.download"):
            text, tag = bist_delayed.download(
                self.path.parent,
                revision,
                self.session_etag if revision == "main" else None,
                metadata=self.feed_metadata,
            )
        if not text:
            with measure("bist.feed.unchanged"):
                return
        with measure("bist.feed.parse_and_publish", size=self.feed_metadata.get("size", 0)):
            now = self.feed_metadata.get("received", now)
            pending = dict(self.pending_bars)
            prior = self.records
            tails = {}
            adjustments = {}
            warnings = set()
            self.install_sessions(
                bist_delayed.validated(
                    text,
                    set(share_universe().symbols),
                    now,
                    pending,
                    prior=prior if revision == "main" else None,
                    tails=tails,
                    history=self.daily,
                    adjustments=adjustments,
                    warnings=warnings,
                ),
                now,
                delayed=True,
                received=now,
            )
            for key, row in pending.items():
                if self.pending_bars.get(key) != row:
                    self._pending_received[key] = now
            self.pending_bars = pending
            if revision == "main":
                self.session_etag = tag
                self.adjustment_warnings = warnings
                self.daily_tails = {
                    s: (prior[s]["date"], rows, adjustments.get(s, 1.0), prior[s].get("data_epoch"))
                    for s, rows in tails.items()
                }

    def update_sessions(self):
        from infrastructure.providers.bist_intraday_archive import fetch_sessions

        now = time.time()
        active = bist_delayed.in_window(now)
        if self.session_bootstrap:
            self.session_bootstrap = False
            if len(self.intraday) < 500:
                for stamp, revision in bist_delayed.WITNESSES:
                    if 0 < (_day(expected_session(now)) - _day(stamp)).days <= 25:
                        try:
                            self.refresh_feed(revision, now)
                        except (httpx.HTTPError, OSError, ValueError):
                            logger.warning("Historical 15m snapshot unavailable")
        # The publisher may send a snapshot just before our delay floor.
        # Release eligible observations even on a subsequent HTTP 304.
        ready = {}
        for (symbol, eligible), row in sorted(self.pending_bars.items()):
            if eligible <= now:
                ready.setdefault(symbol, []).append(row)
        if ready:
            with measure("bist.pending.release", count=len(ready)):
                self.install_sessions(ready.items(), now, delayed=True)
            self.pending_bars = {key: r for key, r in self.pending_bars.items() if key[1] > now}
            self._pending_received = {
                key: self._pending_received[key]
                for key in self.pending_bars
                if key in self._pending_received
            }
        if now < self.session_refresh:
            return
        self.session_refresh = now + (60 if active else 3600)
        if active or self.intraday_count(now) < 550:
            try:
                self.refresh_feed("main", now)
            except (httpx.HTTPError, OSError, ValueError):
                logger.warning("Delayed BIST feed unavailable; keeping prior series", exc_info=True)
                if active:
                    return
        if not active and self.intraday_count(now) < 95:
            sessions = fetch_sessions(self.path.parent, _day(expected_session(now)))
            self.install_sessions(sessions, now)

    def intraday_count(self, now):
        expected = expected_session(now)
        return sum(
            r["date"] == expected or bool(self.active(s, now)) for s, r in self.intraday.items()
        )

    async def poll(self, legacy):
        async with asyncio.TaskGroup() as tasks:
            tasks.create_task(self._poll_daily(legacy))
            tasks.create_task(self._poll_sessions())
            tasks.create_task(self._poll_summaries())

    async def _poll_summaries(self):
        from application.services.bist_screener import warm_legacy_summaries

        while True:
            try:
                if self._pending_studies:
                    await asyncio.to_thread(self.flush_studies)
                if any(
                    "indicators" not in r
                    or "rsi_seeds" not in r
                    or r.get("calculation_version") != CALC_VERSION
                    for r in self.records.values()
                ):
                    await asyncio.to_thread(warm_legacy_summaries, self, limit=12)
                    await asyncio.sleep(0.25)
                    continue
            except Exception:
                logger.warning("BIST screener upgrade deferred", exc_info=True)
            await asyncio.sleep(15)

    async def _poll_daily(self, legacy):
        next_daily = 0.0
        while True:
            try:
                if self.daily_tails:
                    tails, self.daily_tails = self.daily_tails, {}
                    await asyncio.to_thread(self.extend_daily, tails, time.time())
                if time.time() >= next_daily:
                    next_daily = time.time() + 3600
                    await asyncio.to_thread(self.update, legacy)
                    if self.latest == expected_session(time.time()):
                        next_daily = time.time() + 300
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
            await asyncio.sleep(15)

    async def _poll_sessions(self):
        while True:
            try:
                await asyncio.to_thread(self.update_sessions)
            except Exception:
                logger.warning(
                    "BIST session refresh failed; retaining prior sessions", exc_info=True
                )
            if bist_delayed.in_window(time.time()) and self.session_refresh > time.time() + 60:
                self.session_refresh = 0
            await asyncio.sleep(60)

    def quotes(self, symbols, now):
        expected = expected_session(now)
        result = []
        for symbol in symbols:
            key = symbol.upper().removesuffix(".IS")
            row = self.records.get(key)
            if row:
                price = row["last_price"]
                if session := self.active(key, now):
                    value = session["today"]["close"]
                    unverified = unverified_corporate_action(
                        row, session, self.adjustment_warnings, key
                    )
                    result.append(
                        {
                            "symbol": symbol.upper(),
                            "shortName": key,
                            "regularMarketPrice": value,
                            "regularMarketDayLow": session["today"].get("low"),
                            "regularMarketDayHigh": session["today"].get("high"),
                            "history": session.get("history"),
                            "regularMarketChangePercent": (value / price["value"] - 1) * 100
                            if row["date"] == expected_session(session["end"]) and not unverified
                            else None,
                            "source": "bist_delayed",
                            "data_version": session.get("data_epoch"),
                            "forming": False,
                            "candle_end": datetime.fromtimestamp(session["end"], UTC).isoformat(),
                            "state": "stale",
                            "message": datetime.fromtimestamp(session["end"], ISTANBUL).strftime(
                                "Gecikmeli · %H:%M TSİ"
                            )
                            + (" · ölçek doğrulanmadı" if unverified else ""),
                            "provider_time": datetime.fromtimestamp(
                                session["end"], UTC
                            ).isoformat(),
                            "received_at": datetime.fromtimestamp(
                                session.get("received_complete", session["received"]), UTC
                            ).isoformat(),
                        }
                    )
                    continue
                result.append(
                    {
                        "symbol": symbol.upper(),
                        "shortName": key,
                        "regularMarketPrice": price["value"],
                        **row.get("strip", {}),
                        "regularMarketChangePercent": None
                        if unverified_corporate_action(row, None, self.adjustment_warnings, key)
                        else row["change_pct"],
                        "data_version": row.get("data_epoch"),
                        "forming": False,
                        "candle_end": datetime.fromtimestamp(price["source_time"], UTC).isoformat(),
                        "source": price["source"],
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
        result = {}
        for s, r in self.records.items():
            if r["date"] != day:
                continue
            if unverified_corporate_action(r, None, self.adjustment_warnings, s):
                result[s] = {**r, "cells": {}, "indicators": {}, "change_pct": None}
            else:
                result[s] = r
        for s, session in self.intraday.items():
            if session["date"] != day and not self.active(s, now):
                continue
            daily = result.get(s, {"cells": {}, "short": {}})
            if unverified_corporate_action(daily, session, self.adjustment_warnings, s):
                result[s] = {**daily, "cells": {}, "indicators": {}, "change_pct": None}
                continue
            fresh = {
                p: point
                for p, point in session["cells"].items()
                if point["date"] in (day, session["date"])
            }
            result[s] = {
                **daily,
                "cells": {**daily["cells"], **fresh},
                "short": {**daily["short"], **session["short"]},
            }
        return result

    def developing(self, symbols, periods, now):
        from application.services.rsi_tracker import WilderRsi

        result = {}
        for symbol in symbols:
            session = self.active(symbol, now)
            if not session or now - session["end"] > 3600:
                continue
            record = self.records.get(symbol)
            if (
                not record
                or record["date"] != expected_session(session["end"])
                or unverified_corporate_action(record, session, self.adjustment_warnings, symbol)
            ):
                continue
            for period in periods:
                seed = record.get("rsi_seeds", {}).get(period)
                if not seed:
                    continue
                last, count, gain, loss, bars, opening = seed
                value = WilderRsi(last, count, gain, loss).value(session["today"]["close"])
                if value is not None:
                    result[symbol, period] = {
                        "kind": "candle",
                        "value": value,
                        "source": "bist_delayed",
                        "current": True,
                        "bar_time": datetime.fromisoformat(opening or session["date"])
                        .replace(tzinfo=UTC)
                        .timestamp(),
                        "bar_end": session["end"],
                        "received_at": session.get("received_complete", session["received"]),
                        "warmup_bars": bars + 1,
                        "warmup_short": bars + 1 < 100,
                    }
        return result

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
        snapshot["intraday_count"] = self.intraday_count(now)
        snapshot["archive_current"] = self.latest == expected
        snapshot["closed_source"] = ARCHIVE
        for symbol, row in snapshot["rows"].items():
            saved = self.records.get(symbol)
            if not saved:
                for cell in row["cells"].values():
                    if cell["value"] is None and not cell.get("last"):
                        cell.update(status="unavailable", closed_source="bist_no_trade")
                continue
            active = self.active(symbol, now)
            unverified = unverified_corporate_action(
                saved, active, self.adjustment_warnings, symbol
            )
            row["archive_date"] = saved["date"]
            if unverified:
                row["adjustment_unverified"] = True
            row["archive_current"] = saved["date"] == expected
            if (
                not row.get("last_price")
                or saved["last_price"]["source_time"] >= row["last_price"]["source_time"]
            ):
                row["last_price"] = saved["last_price"]
                row["change_pct"] = None if unverified else saved["change_pct"]
            if active:
                value = active["today"]["close"]
                row["last_price"] = {
                    "value": value,
                    "source_time": active["end"],
                    "received_at": active.get("received_complete", active["received"]),
                    "kind": "closed",
                    "source": "bist_delayed",
                }
                row["change_pct"] = (
                    (value / saved["last_price"]["value"] - 1) * 100
                    if saved["date"] == expected_session(active["end"]) and not unverified
                    else None
                )
            for p, cell in row["cells"].items():
                if cell["value"] is not None:
                    continue
                if p in FAST_PERIODS and (session := self.intraday.get(symbol)):
                    if point := session["cells"].get(p):
                        cell["last"] = {
                            **point,
                            "current": not unverified
                            and (
                                point["date"] == expected
                                or bool(active and point["date"] == active["date"])
                            ),
                        }
                    elif p in session["short"] and not cell.get("last"):
                        cell.update(
                            status="insufficient",
                            closed_status="insufficient",
                            closed_source=INTRADAY,
                            closed_bars=session["short"][p],
                        )
                    continue
                if p not in DAILY_TIMEFRAMES and not cell.get("last"):
                    cell.update(status="unavailable", closed_source="bist_daily_only")
                if point := saved["cells"].get(p):
                    cell["last"] = {
                        **point,
                        "current": not unverified and saved["date"] == expected,
                    }
                elif p in saved["short"] and not cell.get("last"):
                    cell.update(
                        closed_status="insufficient",
                        closed_source=ARCHIVE,
                        closed_bars=saved["short"][p],
                        status="insufficient",
                    )
