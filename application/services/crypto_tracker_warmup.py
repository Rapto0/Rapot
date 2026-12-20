"""Prepare closed Binance RSI for the full catalog without live subscriptions."""

import asyncio
import logging
import re
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from time import monotonic, time

from application.services.rsi_tracker import HISTORY_BARS, NATIVE_TIMEFRAMES, WilderRsi
from infrastructure.binance_market_gateway import BinanceUnavailable, candle_interval
from infrastructure.providers.binance_native_indicators import chart_timeframe

logger = logging.getLogger(__name__)
STARTUP_DELAY = 5
GROUP_SPACING = 0.4
RETRY_SECONDS = 60
REFRESH_SECONDS = 6 * 3600
PUBLISH_SECONDS = 15
SUPPORTED_SYMBOL = re.compile(r"^[A-Z0-9]{1,20}USDT$")


def _groups():
    groups = defaultdict(dict)
    for period, native in NATIVE_TIMEFRAMES.items():
        timeframe = chart_timeframe(native)
        interval, _ = candle_interval(timeframe)
        groups[interval][period] = timeframe
    # Prepare at least a useful daily value across the entire universe first.
    return [groups.pop("1d"), *groups.values()]


GROUPS = _groups()


def bar_end(start, timeframe):
    interval, factor = candle_interval(timeframe)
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


def _closed_rsi(closed, now):
    if len(closed) < 15:
        return None
    closed = closed[-HISTORY_BARS:]
    state = WilderRsi(closed[0][2])
    for _, _, price in closed[1:-1]:
        state = state.add(price)
    stamp, end, price = closed[-1]
    value = state.value(price)
    if value is None:
        return None
    return (
        {"value": value, "bar_time": stamp, "received_at": now, "kind": "closed"},
        {"value": price, "source_time": end, "received_at": now},
    )


def closed_observation(bars, timeframe, now, cutoff=None):
    """Use only complete source bars and the existing Wilder RSI definition."""
    return _closed_rsi(_closed_prices(bars, timeframe, now if cutoff is None else cutoff), now)


async def warm_crypto_catalog(gateway, cache, publish):
    """One source interval at a time through the existing shared request budget."""
    pending = {}
    next_publish = monotonic() + PUBLISH_SECONDS

    async def flush():
        nonlocal next_publish
        if pending:
            await publish(pending)
            pending.clear()
        next_publish = monotonic() + PUBLISH_SECONDS

    try:
        # Give the user-facing startup and active alarm workers the first network turns.
        await asyncio.sleep(STARTUP_DELAY)
        while True:
            try:
                catalog = await gateway.symbol_catalog()
            except BinanceUnavailable:
                await asyncio.sleep(RETRY_SECONDS)
                continue
            symbols = [item for item in catalog["symbols"] if SUPPORTED_SYMBOL.fullmatch(item)]
            for group in GROUPS:
                # Missing symbols take priority over older values within each native group.
                ordered = sorted(
                    symbols,
                    key=lambda symbol: min(
                        (
                            cache.rows.get(symbol, {})
                            .get("cells", {})
                            .get(period, {})
                            .get("received_at", 0)
                            for period in group
                        ),
                        default=0,
                    ),
                )
                for symbol in ordered:
                    now = time()
                    row = cache.rows.get(symbol, {})
                    saved = row.get("cells", {})
                    short = row.get("insufficient", {})
                    due = {
                        period: tf
                        for period, tf in group.items()
                        if now
                        - max(
                            saved.get(period, {}).get("received_at", 0),
                            short.get(period, {}).get("received_at", 0),
                        )
                        >= REFRESH_SECONDS
                    }
                    if not due:
                        continue
                    try:
                        cutoff = time() - 1
                        data = await gateway.candles_many(
                            symbol, dict.fromkeys(due.values(), HISTORY_BARS + 1)
                        )
                        now = time()
                        cells = {}
                        insufficient = {}
                        price = None
                        for period, timeframe in due.items():
                            if timeframe not in data:
                                continue
                            closed = _closed_prices(data[timeframe], timeframe, cutoff)
                            point = _closed_rsi(closed, now)
                            if len(closed) < 15:
                                insufficient[period] = {
                                    "closed_bars": len(closed),
                                    "received_at": now,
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
                    if monotonic() >= next_publish:
                        await flush()
                await flush()
            # Refresh the catalog and revisit missing/old observations periodically.
            await asyncio.sleep(RETRY_SECONDS)
    finally:
        await flush()
