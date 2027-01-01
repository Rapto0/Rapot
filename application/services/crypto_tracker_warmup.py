"""Prepare closed Binance RSI for the full catalog without live subscriptions."""

import asyncio
import logging
import os
from array import array
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import batched, zip_longest
from time import monotonic, time

from application.services.rsi_tracker import HISTORY_BARS, NATIVE_TIMEFRAMES, WilderRsi
from domain.tracker_symbols import CRYPTO_PAIR
from infrastructure.binance_market_gateway import (
    BinanceUnavailable,
    candle_interval,
    tracker_interval,
)
from infrastructure.providers.binance_native_indicators import chart_timeframe

logger = logging.getLogger(__name__)
STARTUP_DELAY = 5
GROUP_SPACING = 0.4
RETRY_SECONDS = 60
REFRESH_SECONDS = 6 * 3600
PUBLISH_SECONDS = 15
SHORT_SECONDS = {"15m": 900, "30m": 1800}
WINDOW_SECONDS = {**SHORT_SECONDS, "1h": 3600, "2h": 7200, "4h": 14400}
CLOSE_GRACE = 1


def _groups(interval_for=candle_interval):
    groups = defaultdict(dict)
    for period, native in NATIVE_TIMEFRAMES.items():
        timeframe = chart_timeframe(native)
        interval, _ = interval_for(timeframe)
        groups[interval][period] = timeframe
    # Prepare at least a useful daily value across the entire universe first.
    return [groups.pop("1d"), *groups.values()]


GROUPS = _groups()


def bar_end(start, timeframe):
    interval, factor = candle_interval(timeframe)
    if factor > 1 and interval in ("1d", "1w"):
        boundary = datetime(start.year + 1, 1, 1, tzinfo=UTC)
        if interval == "1w":
            boundary += timedelta(days=(-boundary.weekday()) % 7)
        return min(boundary, start + timedelta(days=factor * (7 if interval == "1w" else 1)))
    if interval == "1M":
        index = start.year * 12 + start.month - 1 + factor
        year, month = divmod(index, 12)
        return datetime(year, month + 1, 1, tzinfo=UTC)
    unit = interval[-1]
    count = int(interval[:-1]) * factor
    return start + timedelta(
        **{{"m": "minutes", "h": "hours", "d": "days", "w": "weeks"}[unit]: count}
    )


def _closed_prices(bars, timeframe, cutoff):
    closed = []
    for bar in bars:
        start = datetime.fromisoformat(bar["time"]).replace(tzinfo=UTC)
        end = bar_end(start, timeframe).timestamp()
        if end <= cutoff:
            closed.append((start.timestamp(), end, bar["close"]))
    return closed


def _closed_rsi(closed, now, prices=None, timeframe=None):
    if prices is None:
        prices = [bar[2] for bar in closed[-HISTORY_BARS:]]
    if len(prices) < 15:
        return None
    state = WilderRsi(prices[0])
    for price in prices[1:-1]:
        state = state.add(price)
    stamp, end, price = closed[-1]
    value = state.value(price)
    if value is None:
        return None
    cell = {
        "value": value,
        "bar_time": stamp,
        "bar_end": end,
        "received_at": now,
        "kind": "closed",
        "warmup_bars": len(prices),
        "warmup_short": len(prices) < 100,
    }
    if timeframe is not None:
        advanced = state.add(price)
        next_end = bar_end(datetime.fromtimestamp(end, UTC), timeframe).timestamp()
        cell["seed"] = [
            advanced.last,
            advanced.count,
            advanced.gain,
            advanced.loss,
            end,
            next_end,
        ]
    return (
        cell,
        {"value": price, "source_time": end, "received_at": now},
    )


def closed_observation(bars, timeframe, now, cutoff=None):
    """Use only complete source bars and the existing Wilder RSI definition."""
    return _closed_rsi(
        _closed_prices(bars, timeframe, now if cutoff is None else cutoff),
        now,
        timeframe=timeframe,
    )


@dataclass(slots=True)
class _Window:
    """Small, volatile close history. Never infer missing or incomplete candles."""

    end: float
    prices: array
    seeded: float

    def limit(self, step, cutoff):
        count = int((cutoff - self.end) // step)
        if cutoff - self.seeded >= REFRESH_SECONDS or count < 1:
            return HISTORY_BARS + 1
        # The previous close is an overlap witness. Binance also returns an open bar.
        return min(HISTORY_BARS + 1, count + 2)


def _developing_seed(closed, timeframe):
    """Build a Wilder developing-bar seed when 14 closed bars precede the 15th open bar."""
    if timeframe is None or len(closed) != 14:
        return None
    prices = [bar[2] for bar in closed]
    state = WilderRsi(prices[0])
    for price in prices[1:]:
        state = state.add(price)
    end = closed[-1][1]
    next_end = bar_end(datetime.fromtimestamp(end, UTC), timeframe).timestamp()
    return [state.last, state.count, state.gain, state.loss, end, next_end]


def _update_window(windows, key, closed, cutoff, limit):
    """Keep the exact rolling 240-close formula and occasionally reconcile in full."""
    step = WINDOW_SECONDS[key[1]]
    previous = windows.pop(key, None)
    contiguous = bool(closed) and all(
        bar[1] == closed[0][1] + i * step for i, bar in enumerate(closed)
    )
    if limit == HISTORY_BARS + 1:
        if len(closed) >= HISTORY_BARS and contiguous:
            tail = closed[-HISTORY_BARS:]
            windows[key] = _Window(tail[-1][1], array("d", (c[2] for c in tail)), cutoff)
        return None
    if previous and contiguous and len(closed) >= 3 and closed[1][1] == previous.end:
        closed = closed[1:]
    if (
        not previous
        or not contiguous
        or len(closed) < 2
        or closed[0][1] != previous.end
        or closed[0][2] != previous.prices[-1]
        or closed[-1][1] != cutoff // step * step
    ):
        # A gap or provider revision must trigger a full read on the next pass.
        raise ValueError("Binance close history is discontinuous")
    prices = previous.prices[len(closed) - 1 :]
    prices.extend(c[2] for c in closed[1:])
    windows[key] = _Window(closed[-1][1], prices, previous.seeded)
    return prices


def _due(row, group, cutoff):
    current = {}
    for period, timeframe in group.items():
        point = row.get("cells", {}).get(period)
        if not point or point.get("kind") != "closed":
            point = row.get("insufficient", {}).get(period)
        if point is None:
            current[period] = timeframe
        elif step := SHORT_SECONDS.get(period):
            end = cutoff // step * step
            observed = point["received_at"]
            if point.get("kind") == "closed":
                observed = point["bar_time"] + step
            if observed < end:
                current[period] = timeframe
        elif point.get("kind") == "closed" and point.get("bar_time"):
            start = datetime.fromtimestamp(point["bar_time"], UTC)
            if (
                bar_end(bar_end(start, timeframe), timeframe).timestamp() <= cutoff
                or cutoff - point["received_at"] >= REFRESH_SECONDS
            ):
                current[period] = timeframe
        elif step := WINDOW_SECONDS.get(period):
            if point["received_at"] < cutoff // step * step:
                current[period] = timeframe
        elif cutoff - point["received_at"] >= REFRESH_SECONDS:
            current[period] = timeframe
    return current


def _completed(cache, symbol):
    """Developing observations and closed checkpoints have independent lifetimes."""
    return getattr(cache, "closed", {}).get(symbol) or cache.rows.get(symbol, {})


def _ordered(symbols, group, cache):
    def age(symbol):
        row = _completed(cache, symbol)

        def received(period):
            point = row.get("cells", {}).get(period)
            if not point or point.get("kind") != "closed":
                point = row.get("insufficient", {}).get(period, {})
            return point.get("received_at", 0)

        return min(map(received, group))

    return sorted(symbols, key=age)


def _schedule(symbols, cache, groups=None):
    """Give longer intervals at least one turn in three."""
    groups = groups or GROUPS
    fast = [g for g in groups if g.keys() <= SHORT_SECONDS.keys()]
    regular = (g for g in groups if g not in fast)
    slow = (
        (symbol, group)
        for group in regular
        for symbol in _ordered(symbols, group, cache)
        if _due(_completed(cache, symbol), group, time() - CLOSE_GRACE)
    )
    urgent = deque()
    slot = None
    while True:
        cutoff = time() - CLOSE_GRACE
        # Revisit short intervals even when the initial history pass takes an hour.
        if not urgent and slot != cutoff // 900:
            slot = cutoff // 900
            queues = [
                [
                    (s, g)
                    for s in _ordered(symbols, g, cache)
                    if _due(_completed(cache, s), g, cutoff)
                ]
                for g in fast
            ]
            urgent.extend(item for pair in zip_longest(*queues) for item in pair if item)
        for _ in range(min(2, len(urgent))):
            yield urgent.popleft()
        if item := next(slow, None):
            yield item
        elif not urgent:
            break


async def warm_crypto_catalog(gateway, cache, publish):
    """Bound parallel groups behind the existing shared request budget."""
    pending = {}
    windows = {}
    next_publish = monotonic() + PUBLISH_SECONDS

    async def flush():
        nonlocal next_publish
        if pending:
            await publish(pending)
            pending.clear()
        next_publish = monotonic() + PUBLISH_SECONDS

    read = getattr(gateway, "tracker_candles", gateway.candles_many)
    groups = _groups(tracker_interval) if hasattr(gateway, "tracker_candles") else GROUPS
    concurrency = {"1": 1, "2": 2, "3": 3, "4": 4}.get(
        os.getenv("CRYPTO_WARMUP_CONCURRENCY", "4"), 4
    )

    async def prepare(symbol, group):
        cutoff = time() - CLOSE_GRACE
        due = _due(_completed(cache, symbol), group, cutoff)
        if not due:
            return
        limits = dict.fromkeys(due.values(), HISTORY_BARS + 1)
        for period, timeframe in due.items():
            if window := windows.get((symbol, period)):
                limits[timeframe] = window.limit(WINDOW_SECONDS[period], cutoff)
        try:
            data = await read(symbol, limits)
            now = time()
            cells = {}
            insufficient = {}
            price = None
            for period, timeframe in due.items():
                if timeframe not in data:
                    continue
                closed = _closed_prices(data[timeframe], timeframe, cutoff)
                prices = None
                if period in WINDOW_SECONDS:
                    try:
                        prices = _update_window(
                            windows, (symbol, period), closed, cutoff, limits[timeframe]
                        )
                    except ValueError:
                        # Isolate one timeframe discontinuity without discarding sibling periods.
                        if limits[timeframe] != HISTORY_BARS + 1:
                            continue
                point = _closed_rsi(closed, now, prices, timeframe=timeframe)
                if point is None:
                    bars = len(prices) if prices is not None else min(len(closed), HISTORY_BARS)
                    dev_seed = _developing_seed(closed, timeframe) if bars == 14 else None
                    insufficient[period] = {
                        "closed_bars": bars,
                        "received_at": now,
                        **({"reason": "constant_series"} if bars >= 15 else {}),
                        **({"seed": dev_seed} if dev_seed is not None else {}),
                    }
                if point is not None:
                    cells[period], quote = point
                    if price is None or quote["source_time"] > price["source_time"]:
                        price = quote
            if cells or insufficient:
                row = pending.setdefault(
                    symbol, {"cells": {}, "insufficient": {}, "last_price": None}
                )
                row["cells"].update(cells)
                row["insufficient"].update(insufficient)
                if price is not None and (
                    row["last_price"] is None
                    or price["source_time"] > row["last_price"]["source_time"]
                ):
                    row["last_price"] = price
            # A provider rejection can be represented by an empty batch.
            # Preserve a longer pause for unavailable data rather than retrying rapidly.
            await asyncio.sleep(GROUP_SPACING if data else 2)
        except (BinanceUnavailable, ValueError):
            logger.debug("Binance closed RSI preparation deferred for %s", symbol)
            await asyncio.sleep(2)

    try:
        # Give the user-facing startup and active alarm workers the first network turns.
        await asyncio.sleep(STARTUP_DELAY)
        while True:
            try:
                catalog = await gateway.symbol_catalog()
            except BinanceUnavailable:
                await asyncio.sleep(RETRY_SECONDS)
                continue
            symbols = [item for item in catalog["symbols"] if CRYPTO_PAIR.fullmatch(item)]
            active = set(symbols)
            windows = {key: value for key, value in windows.items() if key[0] in active}
            for batch in batched(_schedule(symbols, cache, groups), concurrency):
                if wait := getattr(gateway, "retry_in", 0):
                    await flush()
                    await asyncio.sleep(wait)
                async with asyncio.TaskGroup() as tasks:
                    for symbol, group in batch:
                        tasks.create_task(prepare(symbol, group))
                if monotonic() >= next_publish:
                    await flush()
            await flush()
            # Wake promptly after the next quarter-hour close, even after an idle pass.
            await asyncio.sleep(min(RETRY_SECONDS, 900 - (time() - CLOSE_GRACE) % 900))
    finally:
        await flush()
