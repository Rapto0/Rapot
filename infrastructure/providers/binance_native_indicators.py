"""Bridge the existing indicator workers to the API loop's public Binance gateway."""

import asyncio
from collections import defaultdict
from datetime import UTC, datetime
from itertools import batched
from time import monotonic, time

import pandas as pd

from infrastructure.binance_market_gateway import BinanceUnavailable, candle_interval, group_start
from infrastructure.providers.native_indicator_history import validate_history_batch
from websocket_manager import SUBSCRIPTION_BATCH_SIZE


def chart_timeframe(native):
    if native.isdigit():
        minutes = int(native)
        return f"{minutes // 60}h" if minutes >= 60 and minutes % 60 == 0 else f"{minutes}m"
    return native[:-1] + {"D": "d", "W": "wk", "M": "mo"}[native[-1]]


class BinanceNativeIndicatorProvider:
    source = "binance_spot"

    def __init__(self, gateway, loop):
        self.gateway = gateway
        self.loop = loop

    def supports_market(self, market):
        return market == "Kripto"

    def memory_epoch(self):
        return self.gateway.stream.connection_epoch

    data_epoch = memory_epoch

    def custom_indicator_history(self, symbol, *, exchange, timeframe, bars):
        if exchange != "BINANCE":
            raise ValueError("Bu kaynak yalnız Binance Spot içindir.")
        future = asyncio.run_coroutine_threadsafe(
            self.gateway.candles(symbol, chart_timeframe(timeframe), bars), self.loop
        )
        try:
            rows = future.result(timeout=45)
        finally:
            future.cancel()
        return self._history_frame(rows, timeframe)

    def custom_indicator_histories(self, symbol, *, exchange, requests):
        if exchange != "BINANCE":
            raise ValueError("Bu kaynak yalnız Binance Spot içindir.")
        validate_history_batch(symbol, exchange, requests)

        selections = {chart_timeframe(tf): count for tf, count in requests.items()}
        future = asyncio.run_coroutine_threadsafe(
            self.gateway.candles_many(symbol, selections), self.loop
        )
        try:
            batches = future.result(timeout=45)
        finally:
            future.cancel()
        result = {}
        for timeframe in requests:
            rows = batches.get(chart_timeframe(timeframe), ())
            if len(rows) >= 2:
                result[timeframe] = self._history_frame(rows, timeframe)
        return result

    def tracker_opening_history(self, requests, bars):
        async def read():
            return await asyncio.gather(
                *(
                    self.gateway.candles(symbol, chart_timeframe(tf), bars)
                    for symbol, tf in requests.items()
                ),
                return_exceptions=True,
            )

        future = asyncio.run_coroutine_threadsafe(read(), self.loop)
        try:
            results = future.result(timeout=20)
        finally:
            future.cancel()
        return {
            symbol: self._history_frame(rows, timeframe)
            for (symbol, timeframe), rows in zip(requests.items(), results, strict=True)
            if isinstance(rows, list) and len(rows) >= 2
        }

    @staticmethod
    def _history_frame(rows, timeframe):
        if len(rows) < 2:
            raise ValueError("Gösterge için yeterli Binance geçmişi yok.")
        frame = pd.DataFrame.from_records(rows).set_index("time")
        frame.index = pd.to_datetime(frame.index, utc=True)
        frame.rename(columns=str.title, inplace=True)
        frame.attrs.update(
            native_timeframe=timeframe, session_metadata={"exchange": "binance_spot"}
        )
        return frame

    def create_custom_indicator_stream(self, callback):
        return BinanceIndicatorStream(self, callback)


class BinanceIndicatorStream:
    """One shared upstream subscription per symbol/base interval; no extra sockets."""

    def __init__(self, provider, callback):
        self.provider = provider
        self.stream = provider.gateway.stream
        self.callback = callback
        self.epoch = provider.memory_epoch()
        self.closed = False
        self.targets = {}
        self.members = set()
        self.physical = set()
        self.witnesses = {}
        self.latest_opens = {}
        self.pending = set()
        self.retry_at = {}
        self.tasks = set()
        self.revision = 0
        self._plan_lock = asyncio.Lock()
        self.provider.loop.call_soon_threadsafe(self._listen)

    @property
    def connected(self):
        return (
            not self.closed and self.stream.connected and self.epoch == self.provider.memory_epoch()
        )

    def _listen(self):
        if not self.closed:
            self.stream.on("ticker", self._quote)
            self.stream.on("kline", self._kline)

    def configure(self, wanted, *, member_slots):
        self.provider.loop.call_soon_threadsafe(self._schedule_configure, frozenset(wanted))

    def _schedule_configure(self, wanted):
        if not self.closed:
            self.revision += 1
            self._task(self._configure(wanted, self.revision))

    def _task(self, coroutine):
        task = self.provider.loop.create_task(coroutine)
        self.tasks.add(task)
        task.add_done_callback(self._finished)

    def _finished(self, task):
        self.tasks.discard(task)
        if not task.cancelled() and task.exception() is not None and not self.closed:
            self.callback({"kind": "gap"})

    async def _configure(self, wanted, revision):
        async with self._plan_lock:
            if self.closed or revision != self.revision:
                return
            targets = defaultdict(dict)
            for key in wanted:
                market, symbol, tf = key
                try:
                    interval, factor = candle_interval(chart_timeframe(tf))
                except (ValueError, KeyError):
                    self.callback({"kind": "rejected", "key": key})
                    continue
                if market == "Kripto":
                    targets[symbol, interval][key] = factor
            self.targets = targets
            self.members = {symbol for symbol, _ in targets}
            self.witnesses = {key: rows for key, rows in self.witnesses.items() if key in wanted}
            self.latest_opens = {
                key: stamp for key, stamp in self.latest_opens.items() if key in targets
            }
            self.retry_at = {key: at for key, at in self.retry_at.items() if key in wanted}
            removed = sorted(self.physical - targets.keys())
            if removed:
                # Certify the incoming page's daily anchors while releasing the outgoing
                # page, if the shared Binance connection has capacity for the overlap.
                daily = tuple(
                    sorted(key for key in targets.keys() - self.physical if key[1] == "1d")[
                        :SUBSCRIPTION_BATCH_SIZE
                    ]
                )
                if daily and await self.stream.subscribe_kline_group(daily, skip_if_full=True):
                    self.physical.update(daily)
            for group in batched(removed, SUBSCRIPTION_BATCH_SIZE):
                if self.closed or revision != self.revision:
                    return
                self.physical.difference_update(group)
                await self.stream.unsubscribe_kline_group(group)
            additions = sorted(
                targets.keys() - self.physical, key=lambda item: (item[1] != "1d", item)
            )
            for group in batched(additions, SUBSCRIPTION_BATCH_SIZE):
                if self.closed or revision != self.revision:
                    return
                await self.stream.subscribe_kline_group(group)
                self.physical.update(group)

    def _quote(self, quote):
        if self.connected and quote["symbol"] in self.members:
            self.callback(
                {
                    "kind": "quote",
                    "member": ("Kripto", quote["symbol"]),
                    "price": quote["price"],
                    "received_at": time(),
                    "source_timestamp": datetime.fromisoformat(quote["timestamp"]).timestamp(),
                }
            )

    def _kline(self, bar):
        if not self.connected:
            return
        physical = bar["symbol"], bar["interval"]
        targets = self.targets.get(physical)
        if not targets or bar["time"] < self.latest_opens.get(physical, 0):
            return
        self.latest_opens[physical] = bar["time"]
        missing = {}
        for key, factor in targets.items():
            start = group_start(bar["time"], physical[1], factor) // 1000
            pair = self.witnesses.get(key)
            if not pair or pair[-1][0] != start:
                if self.retry_at.get(key, 0) <= monotonic():
                    missing[chart_timeframe(key[2])] = key
                continue
            current = pair[-1]
            high, low = max(current[2], bar["high"]), min(current[3], bar["low"])
            if high != current[2] or low != current[3]:
                current[2:5] = [high, low, bar["close"]]
                self._publish(key, pair)

        if missing and len(self.pending) < 4 and physical not in self.pending:
            self.pending.add(physical)
            self._task(self._seed_pairs(physical, missing))

    async def _seed_pairs(self, physical, missing):
        try:
            results = await self.provider.gateway.candles_many(
                physical[0], dict.fromkeys(missing, 2)
            )
            if not self.connected:
                return
            targets = self.targets.get(physical, {})
            for timeframe, key in missing.items():
                if key not in targets:
                    continue
                rows = results.get(timeframe, ())
                if len(rows) != 2:
                    self.retry_at[key] = monotonic() + 30
                    continue
                pair = [
                    [
                        datetime.fromisoformat(row["time"]).replace(tzinfo=UTC).timestamp(),
                        row["open"],
                        row["high"],
                        row["low"],
                        row["close"],
                    ]
                    for row in rows
                ]
                latest = self.latest_opens[physical]
                if pair[-1][0] != group_start(latest, physical[1], targets[key]) // 1000:
                    self.retry_at[key] = monotonic() + 2
                    continue
                self.retry_at.pop(key, None)
                self.witnesses[key] = pair
                self._publish(key, pair)
        except (BinanceUnavailable, ValueError, RuntimeError, OSError):
            for key in missing.values():
                if key in self.targets.get(physical, {}):
                    self.retry_at[key] = monotonic() + 30
        finally:
            self.pending.discard(physical)

    def _publish(self, key, pair):
        self.callback(
            {
                "kind": "bars",
                "key": key,
                "rows": tuple(tuple(row) for row in pair),
                "received_at": time(),
                "metadata": {"exchange": "binance_spot"},
            }
        )

    def status(self):
        return {"connected": int(self.connected), "subscriptions": len(self.physical)}

    def close(self):
        if not self.closed:
            self.closed = True
            future = asyncio.run_coroutine_threadsafe(self._release(), self.provider.loop)
            # Called by an existing indicator worker, while the API loop remains available.
            future.result()

    async def _release(self):
        self.stream.off("ticker", self._quote)
        self.stream.off("kline", self._kline)
        for task in tuple(self.tasks):
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        for group in batched(sorted(self.physical), SUBSCRIPTION_BATCH_SIZE):
            await self.stream.unsubscribe_kline_group(group)
        self.physical.clear()
