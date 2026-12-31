"""Read already stored, source-labelled daily BIST bars without network access."""

import asyncio
import json
import logging
import sqlite3
from contextlib import closing
from datetime import UTC, date, datetime, time
from pathlib import Path
from urllib.parse import quote

import pandas as pd

from infrastructure.providers.bist_daily import MarketSourceError, daily_bars, last_day_for_history
from infrastructure.providers.exchange_calendar import ISTANBUL, bist_close, session_calendar

logger = logging.getLogger(__name__)
SOURCE = "bist_yahoo_local_cache"
DAILY_TIMEFRAMES = {
    **{f"{n}D": f"{n}d" for n in range(1, 7)},
    **{f"{n}W": f"{n}wk" for n in range(1, 4)},
    **{f"{n}M": f"{n}mo" for n in range(1, 3)},
}
MAX_RECORD_BYTES = 8 * 1024 * 1024


def _close_timestamp(day):
    if session_calendar.day_type("BIST", day) in ("regular", "half"):
        return bist_close(day).timestamp()
    # Archived legacy dates have no intraday session profile.
    return datetime.combine(day, time(18, 15), ISTANBUL).timestamp()


def _frame(rows):
    frame = pd.DataFrame.from_records(rows)
    frame.index = pd.to_datetime(frame.pop("time"))
    return frame.rename(columns=str.title)


class CachedBistHistory:
    source = SOURCE

    def __init__(self, path):
        self.path = Path(path)
        self.records = {}
        self.versions = {}

    def _connect(self):
        location = quote(self.path.resolve().as_posix(), safe="/:")
        return sqlite3.connect(f"file:{location}?mode=ro", uri=True, timeout=2)

    def read_daily(self, symbol):
        if not self.path.is_file():
            return [], 0
        try:
            with closing(self._connect()) as db:
                record = db.execute(
                    """SELECT data_json, created_at FROM price_cache
                       WHERE symbol=? AND market_type='BIST' AND length(data_json)<=?""",
                    (symbol, MAX_RECORD_BYTES),
                ).fetchone()
            if record is None:
                return [], 0
            payload = json.loads(record[0])
            # Untagged historical caches and retired provider records cannot prove their origin.
            if payload.get("source_hint") != "yfinance_bist":
                return [], 0
            captured = datetime.fromisoformat(record[1]).replace(tzinfo=UTC)
            cutoff = min(last_day_for_history(None), last_day_for_history(None, captured))
            columns = payload["columns"]
            rows = [
                {
                    "date": stamp,
                    **{
                        key.lower(): columns[key][stamp]
                        for key in ("Open", "High", "Low", "Close", "Volume")
                    },
                }
                for stamp in sorted(columns["Close"])
                if date.fromisoformat(stamp) <= cutoff
            ]
            return daily_bars(rows, "date", cutoff, len(rows)), captured.timestamp()
        except (OSError, sqlite3.Error, ValueError, KeyError, TypeError):
            logger.debug("Local BIST history unavailable for %s", symbol)
            return [], 0

    @staticmethod
    def _resample(frame, timeframe):
        from data_loader import resample_bist_data

        if timeframe not in DAILY_TIMEFRAMES.values():
            raise ValueError("Yerel BIST kaynağında yalnız günlük ve üstü mumlar bulunur.")
        return resample_bist_data(frame, timeframe)

    async def candles(self, symbol, timeframe, limit, before=None):
        def read():
            rows, _ = self.read_daily(symbol)
            if not rows:
                raise MarketSourceError("Bu hisse için kayıtlı günlük mum yok.")
            frame = self._resample(_frame(rows), timeframe)
            if frame is None:
                return []
            if before is not None:
                cutoff = datetime.fromtimestamp(before / 1000, UTC).replace(tzinfo=None)
                frame = frame[frame.index < cutoff]
            return [
                {
                    "time": stamp.date().isoformat(),
                    **{
                        key.lower(): float(row[key])
                        for key in ("Open", "High", "Low", "Close", "Volume")
                    },
                }
                for stamp, row in frame.tail(limit).iterrows()
            ]

        return await asyncio.to_thread(read)

    def refresh(self):
        from application.services.rsi_tracker import HISTORY_BARS, WilderRsi

        if not self.path.is_file():
            return
        try:
            with closing(self._connect()) as db:
                versions = {
                    row[0]: row[1:]
                    for row in db.execute(
                        "SELECT symbol, created_at, row_count, last_date, length(data_json) FROM price_cache WHERE market_type='BIST'"
                    )
                }
        except sqlite3.Error:
            return
        records = {}
        for symbol, version in versions.items():
            if self.versions.get(symbol) == version:
                if symbol in self.records:
                    records[symbol] = self.records[symbol]
                continue
            rows, captured = self.read_daily(symbol)
            if not rows:
                continue
            daily = _frame(rows)
            cells = {}
            for period, timeframe in DAILY_TIMEFRAMES.items():
                complete = self._resample(daily, timeframe)
                if complete is None:
                    continue
                # Multi-day groups are counted in actual recorded trading days.
                # Keep a conservative completed weekly/monthly group as the tail.
                frame = complete
                count, unit = int(period[:-1]), period[-1]
                if (unit == "D" and len(daily) % count) or unit in {"W", "M"}:
                    frame = frame.iloc[:-1]
                if len(frame) < 15:
                    continue
                closes = frame["Close"].tail(HISTORY_BARS).tolist()
                state = WilderRsi(closes[0])
                for value in closes[1:-1]:
                    state = state.add(value)
                value = state.value(closes[-1])
                if value is None:
                    continue
                start = frame.index[-1]
                # The next group's opening date bounds the completed group's last day.
                next_index = complete.index.searchsorted(start, side="right")
                next_start = complete.index[next_index] if next_index < len(complete) else None
                end_index = (
                    daily.index.searchsorted(next_start) - 1
                    if next_start is not None
                    else len(daily) - 1
                )
                end = _close_timestamp(daily.index[end_index].date())
                cells[period] = {
                    "value": value,
                    "bar_time": start.tz_localize("UTC").timestamp(),
                    "bar_end": end,
                    "received_at": captured,
                    "kind": "closed",
                    "source": SOURCE,
                }
            last = rows[-1]
            previous = rows[-2]["close"] if len(rows) > 1 else None
            change = (last["close"] / previous - 1) * 100 if previous else None
            records[symbol] = {
                "cells": cells,
                "change_pct": change,
                "last_price": {
                    "value": last["close"],
                    "source_time": _close_timestamp(date.fromisoformat(last["time"])),
                    "received_at": captured,
                    "kind": "closed",
                    "source": SOURCE,
                },
            }
        self.records = records
        self.versions = versions

    def quotes(self, symbols):
        result = []
        for symbol in symbols:
            record = self.records.get(symbol.upper().removesuffix(".IS"))
            if record is None:
                continue
            price = record["last_price"]
            result.append(
                {
                    "symbol": symbol.upper(),
                    "shortName": symbol.upper().removesuffix(".IS"),
                    "regularMarketPrice": price["value"],
                    "regularMarketChangePercent": record["change_pct"],
                    "source": SOURCE,
                    "state": "stale",
                    "message": "Kayıtlı gün sonu verisi",
                    "provider_time": datetime.fromtimestamp(price["source_time"], UTC).isoformat(),
                    "received_at": datetime.fromtimestamp(price["received_at"], UTC).isoformat(),
                }
            )
        return result

    def ranking(self, periods, now):
        from application.services.rsi_tracker import DISPLAY_SECONDS

        return {
            (symbol, period): point["value"]
            for symbol, row in self.records.items()
            for period, point in row["cells"].items()
            if period in periods and 0 <= now - point["received_at"] <= DISPLAY_SECONDS
        }

    def enrich(self, snapshot):
        for symbol, row in snapshot["rows"].items():
            saved = self.records.get(symbol)
            if saved is None:
                continue
            if row["price"] is None and (
                not row.get("last_price")
                or saved["last_price"]["source_time"] > row["last_price"]["source_time"]
            ):
                row["last_price"] = saved["last_price"]
                snapshot["closed_source"] = SOURCE
            for period, cell in row["cells"].items():
                point = saved["cells"].get(period)
                if (
                    point
                    and cell["value"] is None
                    and (
                        not cell.get("last")
                        or point["bar_end"] > cell["last"].get("bar_end", cell["last"]["bar_time"])
                    )
                ):
                    cell["last"] = point
                    snapshot["closed_source"] = SOURCE
        return snapshot
