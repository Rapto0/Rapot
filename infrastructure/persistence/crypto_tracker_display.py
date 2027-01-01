"""Bounded, atomic checkpoint of observed Binance RSI values for display only."""

import json
import math
import os
import tempfile
import threading
from copy import copy
from datetime import UTC, datetime
from pathlib import Path
from time import time

from application.services.rsi_tracker import DISPLAY_SECONDS, HISTORY_BARS, NATIVE_TIMEFRAMES
from domain.tracker_symbols import CRYPTO_PAIR

MAX_SYMBOLS = 1200
MAX_BYTES = 8 * 1024 * 1024


def _finite(value):
    return type(value) in (int, float) and -1e20 < value < 1e20 and math.isfinite(value)


def _valid(point, time_key, now, *, price=False):
    if not isinstance(point, dict):
        return False
    value, stamp, received = (point.get(k) for k in ("value", time_key, "received_at"))
    return (
        all(map(_finite, (value, stamp, received)))
        and (value > 0 if price else 0 <= value <= 100)
        and 0 < stamp <= received + 5
        and -5 <= now - received <= DISPLAY_SECONDS
    )


def _valid_seed(seed):
    return (
        isinstance(seed, (list, tuple))
        and len(seed) == 6
        and all(map(_finite, seed))
        and seed[0] > 0
        and int(seed[1]) in (13, 14)
        and seed[2] >= 0
        and seed[3] >= 0
        and 0 < seed[4] < seed[5]
    )


def _valid_insufficient(point, now):
    return (
        isinstance(point, dict)
        and type(point.get("closed_bars")) is int
        and (
            0 <= point["closed_bars"] < 15
            or (
                point.get("reason") == "constant_series"
                and 15 <= point["closed_bars"] <= HISTORY_BARS
            )
        )
        and _finite(point.get("received_at"))
        and -5 <= now - point["received_at"] <= DISPLAY_SECONDS
    )


def _prefer(point, prior):
    # An old observation of an open monthly bar can otherwise mask every
    # subsequent refresh of the most recent completed month.
    if point["kind"] != prior["kind"]:
        if point["bar_time"] == prior["bar_time"]:
            return point["kind"] == "closed"
        if point["received_at"] == prior["received_at"]:
            # Simultaneous publications retain the newer open bar here and
            # the preceding close in the independent closed checkpoint.
            return point["bar_time"] > prior["bar_time"]
        if point["kind"] == "closed":
            return (
                point["bar_time"] > prior["bar_time"]
                or point["received_at"] >= prior["received_at"]
            )
        return point["bar_time"] > prior["bar_time"] and point["received_at"] > prior["received_at"]
    return (point["bar_time"], point["received_at"]) >= (prior["bar_time"], prior["received_at"])


class CryptoTrackerDisplay:
    def __init__(self, directory: Path):
        self.path = directory / "crypto-tracker-display.json"
        self._publication = threading.Lock()
        self.rows = {}
        self.closed = {}

    def snapshot(self):
        """Pin both published dictionaries. Checkpoint writes always replace them."""
        with self._publication:
            return copy(self)

    def load(self):
        if not self.path.exists():
            return
        with self.path.open("rb") as stream:
            raw = stream.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("Tracker display exceeds checkpoint size")
        data = json.loads(raw)
        if (
            not isinstance(data, dict)
            or data.get("version") not in (1, 2, 3)
            or not isinstance(data.get("rows"), dict)
        ):
            raise ValueError("Invalid tracker display checkpoint")
        self.rows = self._merge({}, data["rows"], time())
        self.closed = self._merge(
            {}, data.get("closed", {}) if isinstance(data.get("closed"), dict) else {}, time()
        )
        if data["version"] < 3:
            # Derived multi-bar periods now preserve true Binance listing bars.
            derived = ("2D", "3D", "4D", "5D", "6D", "2W", "3W", "2M")
            for store in (self.rows, self.closed):
                for row in store.values():
                    for p in derived:
                        row["cells"].pop(p, None)
                        row["insufficient"].pop(p, None)
        self.closed = self._merge(self.closed, self._closed_only(self.rows), time())

    @staticmethod
    def _closed_only(rows):
        return {
            s: {
                "insufficient": row.get("insufficient", {}),
                "cells": {
                    p: c
                    for p, c in row.get("cells", {}).items()
                    if isinstance(c, dict) and c.get("kind") == "closed"
                },
            }
            for s, row in rows.items()
            if isinstance(row, dict) and isinstance(row.get("cells", {}), dict)
        }

    @staticmethod
    def _merge(previous, incoming, now):
        merged = {}
        for symbol in dict.fromkeys((*previous, *incoming)):
            if not CRYPTO_PAIR.fullmatch(symbol):
                continue
            cells, insufficient, price = {}, {}, None
            for source in (previous.get(symbol), incoming.get(symbol)):
                if not isinstance(source, dict):
                    continue
                next_price = source.get("last_price")
                if _valid(next_price, "source_time", now, price=True) and (
                    price is None or next_price["source_time"] >= price["source_time"]
                ):
                    price = next_price
                short = source.get("insufficient")
                if isinstance(short, dict):
                    for period, point in short.items():
                        if period not in NATIVE_TIMEFRAMES or not _valid_insufficient(point, now):
                            continue
                        prior = insufficient.get(period)
                        if prior is None or point["received_at"] >= prior["received_at"]:
                            insufficient[period] = point
                values = source.get("cells")
                if not isinstance(values, dict):
                    continue
                for period, point in values.items():
                    if period not in NATIVE_TIMEFRAMES or not _valid(point, "bar_time", now):
                        continue
                    if point.get("kind") not in ("closed", "candle"):
                        continue
                    prior = cells.get(period)
                    if prior is None or _prefer(point, prior):
                        # Preserve Wilder seed/warmup metadata when a live rollover refreshes the same close.
                        if (
                            prior is not None
                            and point.get("kind") == "closed"
                            and prior.get("kind") == "closed"
                            and point.get("bar_time") == prior.get("bar_time")
                            and "seed" not in point
                            and "seed" in prior
                        ):
                            point = {
                                **point,
                                "seed": prior["seed"],
                                **{
                                    k: prior[k]
                                    for k in ("warmup_bars", "warmup_short", "bar_end")
                                    if k not in point and k in prior
                                },
                            }
                        cells[period] = point
            for period in list(insufficient.keys() & cells.keys()):
                point = cells[period]
                if point["received_at"] >= insufficient[period]["received_at"]:
                    del insufficient[period]
                else:
                    del cells[period]
            if cells or insufficient:
                merged[symbol] = {"cells": cells, "insufficient": insufficient, "last_price": price}
        if len(merged) > MAX_SYMBOLS:
            newest = sorted(
                merged,
                key=lambda key: max(
                    p["received_at"]
                    for p in (*merged[key]["cells"].values(), *merged[key]["insufficient"].values())
                ),
                reverse=True,
            )
            merged = {symbol: merged[symbol] for symbol in newest[:MAX_SYMBOLS]}
        return merged

    def checkpoint(self, observed):
        current = self._merge(self.rows, observed, time())
        closed = self._merge(self.closed, self._closed_only(observed), time())
        if current == self.rows and closed == self.closed:
            return
        raw = json.dumps(
            {
                "version": 3,
                "rows": current,
                "closed": {
                    s: {
                        "insufficient": row["insufficient"],
                        "cells": {
                            p: c
                            for p, c in row["cells"].items()
                            if current.get(s, {}).get("cells", {}).get(p) != c
                        },
                    }
                    for s, row in closed.items()
                },
            },
            separators=(",", ":"),
            allow_nan=False,
        ).encode()
        if len(raw) > MAX_BYTES:
            raise ValueError("Tracker display exceeds checkpoint size")
        with tempfile.NamedTemporaryFile(
            dir=self.path.parent, prefix=".crypto-tracker-", delete=False
        ) as file:
            temporary = Path(file.name)
        try:
            with temporary.open("wb") as stream:
                stream.write(raw)
                stream.flush()
                os.fsync(stream.fileno())
            temporary.replace(self.path)
        finally:
            temporary.unlink(missing_ok=True)
        with self._publication:
            self.rows = current
            self.closed = closed

    def enrich(self, snapshot):
        now = snapshot["observed_at"]
        records = self.rows
        for symbol, row in snapshot["rows"].items():
            saved = records.get(symbol)
            if not saved:
                continue
            price = saved["last_price"]
            if _valid(price, "source_time", now, price=True) and (
                not row.get("last_price") or price["source_time"] > row["last_price"]["source_time"]
            ):
                row["last_price"] = {**price, "source": "binance_spot"}
            for period, cell in row["cells"].items():
                point = saved["cells"].get(period)
                if (
                    cell["value"] is None
                    and cell["status"] != "insufficient"
                    and _valid(point, "bar_time", now)
                    and (not cell.get("last") or _prefer(point, cell["last"]))
                ):
                    cell["last"] = {k: v for k, v in point.items() if k != "seed"}
                    cell["last"]["source"] = "binance_spot"
                short = self.closed.get(symbol, saved).get("insufficient", {}).get(period)
                if _valid_insufficient(short, now):
                    cell["closed_status"] = "insufficient"
                    cell["closed_source"] = "binance_spot"
                    cell["closed_bars"] = short["closed_bars"]
                    if short.get("reason"):
                        cell["closed_reason"] = short["reason"]
                    if not cell.get("last") and cell["status"] in {"waiting", "capacity"}:
                        cell["status"] = "insufficient"

    def prefer_observation(self, symbol, period, point, now):
        cached = self.rows.get(symbol, {}).get("cells", {}).get(period)
        return not _valid(cached, "bar_time", now) or _prefer(point, cached)

    def insufficient(self, periods, now):
        return {
            (symbol, period)
            for symbol, row in self.closed.items()
            for period, point in row.get("insufficient", {}).items()
            if period in periods and _valid_insufficient(point, now)
        }

    def closed_readings(self, symbols, periods, now, *, include_stale=False):
        from application.services.crypto_tracker_warmup import bar_end
        from infrastructure.providers.binance_native_indicators import chart_timeframe

        rows = self.closed
        frames = {period: chart_timeframe(NATIVE_TIMEFRAMES[period]) for period in periods}
        for symbol in symbols:
            cells = {
                **self.rows.get(symbol, {}).get("cells", {}),
                **rows.get(symbol, {}).get("cells", {}),
            }
            for period in periods:
                point = cells.get(period)
                if _valid(point, "bar_time", now) and point.get("kind") == "closed":
                    timeframe = frames[period]
                    end = bar_end(datetime.fromtimestamp(point["bar_time"], UTC), timeframe)
                    timestamp = end.timestamp()
                    if timestamp > min(now, point["received_at"]):
                        continue
                    current = now < bar_end(end, timeframe).timestamp()
                    if not current and not include_stale:
                        continue
                    yield (
                        symbol,
                        period,
                        {
                            **{k: v for k, v in point.items() if k != "seed"},
                            "source": "binance_spot",
                            "bar_end": timestamp,
                            "current": current,
                        },
                    )

    def developing(self, symbols, periods, tickers, now):
        from application.services.rsi_tracker import WilderRsi

        result = {}
        rows = self.closed
        for symbol in symbols:
            ticker = tickers.get(symbol)
            if not ticker or len(ticker) < 2:
                continue
            quote_time, price = ticker[0], ticker[1]
            if (
                not _finite(quote_time)
                or not _finite(price)
                or price <= 0
                or not (-5 <= now - quote_time <= 30)
            ):
                continue
            cells = {
                **self.rows.get(symbol, {}).get("cells", {}),
                **rows.get(symbol, {}).get("cells", {}),
            }
            shorts = {
                **self.rows.get(symbol, {}).get("insufficient", {}),
                **rows.get(symbol, {}).get("insufficient", {}),
            }
            for period in periods:
                point = cells.get(period)
                if _valid(point, "bar_time", now) and point.get("kind") == "closed":
                    seed = point.get("seed")
                    warmup = int(point.get("warmup_bars", 240)) + 1
                else:
                    short = shorts.get(period)
                    if not _valid_insufficient(short, now):
                        continue
                    seed = short.get("seed")
                    warmup = int(short.get("closed_bars", 14)) + 1
                if not _valid_seed(seed) or not (
                    seed[4] <= quote_time < seed[5] and seed[4] <= now < seed[5]
                ):
                    continue
                value = WilderRsi(seed[0], int(seed[1]), seed[2], seed[3]).value(price)
                if value is not None:
                    result[symbol, period] = {
                        "kind": "candle",
                        "value": value,
                        "source": "binance_spot",
                        "current": True,
                        "bar_time": seed[4],
                        "source_time": quote_time,
                        "bar_end": seed[5],
                        "received_at": now,
                        "warmup_bars": warmup,
                        "warmup_short": warmup < 100,
                    }
        return result

    def ranking(self, periods, now):
        return {
            (symbol, period): point["value"]
            for symbol, row in self.rows.items()
            for period, point in row["cells"].items()
            if period in periods and _valid(point, "bar_time", now)
        }
