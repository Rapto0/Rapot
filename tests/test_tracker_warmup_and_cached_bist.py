import asyncio
import json
import sqlite3
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pandas as pd
import pytest

from application.services import crypto_tracker_warmup as warm
from infrastructure.providers.bist_cached_history import SOURCE, CachedBistHistory
from infrastructure.providers.bist_daily import MarketSourceError


def bars():
    start = datetime(2026, 11, 30, tzinfo=UTC)
    return [
        {"time": (start + timedelta(minutes=15 * i)).isoformat(), "close": 100 + i}
        for i in range(40)
    ]


def test_warmup_excludes_open_and_recently_closed_bars():
    data = bars()
    opened = datetime.fromisoformat(data[-1]["time"]).timestamp()
    point, quote = warm.closed_observation(data, "15m", opened + 900, opened - 1)
    assert point["bar_time"] == opened - 1800
    assert point["value"] == 100
    assert quote["source_time"] == opened - 900
    assert quote["value"] == 137
    assert warm.bar_end(datetime(2026, 11, 1, tzinfo=UTC), "2mo") == datetime(
        2027, 1, 1, tzinfo=UTC
    )


@pytest.mark.asyncio
async def test_warmup_prepares_off_page_symbols_without_new_live_subscriptions(monkeypatch):
    monkeypatch.setattr(warm, "STARTUP_DELAY", 0)
    monkeypatch.setattr(warm, "GROUP_SPACING", 0)
    monkeypatch.setattr(warm, "GROUPS", [{"15m": "15m"}])
    members = [f"COIN{i:02d}USDT" for i in range(31)]
    calls = []
    published = {}
    done = asyncio.Event()

    class Gateway:
        async def symbol_catalog(self):
            return {"symbols": [*members, "\u00c4USDT"]}

        async def candles_many(self, symbol, requests):
            calls.append(symbol)
            assert requests == {"15m": warm.HISTORY_BARS + 1}
            return {"15m": bars()}

    async def publish(rows):
        published.update(rows)
        if len(published) == len(members):
            done.set()

    task = asyncio.create_task(
        warm.warm_crypto_catalog(Gateway(), SimpleNamespace(rows={}), publish)
    )
    try:
        await asyncio.wait_for(done.wait(), timeout=2)
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    assert calls == members
    assert set(published) == set(members)
    assert published[members[-1]]["cells"]["15m"]["kind"] == "closed"


@pytest.mark.asyncio
async def test_cached_bist_chart_and_tracker_use_only_completed_source_tagged_daily_candles(
    tmp_path,
):
    path = tmp_path / "price_cache.db"
    dates = pd.bdate_range("2026-11-02", "2026-12-01").strftime("%Y-%m-%d").tolist()
    columns = {
        key: {day: 100 + i + offset for i, day in enumerate(dates)}
        for key, offset in (("Open", 0), ("High", 2), ("Low", -1), ("Close", 1), ("Volume", 80))
    }
    with sqlite3.connect(path) as db:
        db.execute(
            "CREATE TABLE price_cache (symbol, market_type, data_json, created_at, row_count, last_date)"
        )
        for symbol, source in (("THYAO", "yfinance_bist"), ("ASELS", None)):
            db.execute(
                "INSERT INTO price_cache VALUES (?, 'BIST', ?, '2026-12-01 14:00:00', ?, ?)",
                (
                    symbol,
                    json.dumps({"source_hint": source, "columns": columns}),
                    len(dates),
                    dates[-1],
                ),
            )
    cache = CachedBistHistory(path)
    rows = await cache.candles("THYAO", "1d", 100)
    # At capture (17:00 TRT), the same-day candle may still have been open.
    assert rows[-1]["time"] == "2026-11-30"
    before = int(datetime(2026, 11, 30, tzinfo=UTC).timestamp() * 1000)
    assert (await cache.candles("THYAO", "1d", 1, before))[0]["time"] == "2026-11-27"
    with pytest.raises(MarketSourceError):
        await cache.candles("ASELS", "1d", 10)
    cache.refresh()
    assert cache.records["THYAO"]["cells"]["1D"]["source"] == SOURCE
    assert cache.records["THYAO"]["cells"]["1D"]["value"] == 100
    assert "ASELS" not in cache.records
    assert cache.quotes(["THYAO.IS"])[0]["state"] == "stale"
    assert cache.quotes(["ASELS.IS"]) == []


def test_expired_bist_cache_remains_available_for_read_only_chart(monkeypatch, tmp_path):
    import price_cache

    path = tmp_path / "source-cache.sqlite3"
    monkeypatch.setattr(price_cache, "CACHE_DB_PATH", path)
    cache = price_cache.PriceCache()
    frame = pd.DataFrame(
        {"Open": [10.0], "High": [11.0], "Low": [9.0], "Close": [10.5], "Volume": [100.0]},
        index=pd.to_datetime(["2026-11-30"]),
    )
    frame.attrs.update(history_start="01-01-2010", source_hint="yfinance_bist")
    assert cache.set("THYAO", "BIST", frame, ttl_seconds=-1)
    assert cache.get("THYAO", "BIST") is None
    assert CachedBistHistory(path).read_daily("THYAO")[0][0]["close"] == 10.5
    assert cache.set("BTCUSDT", "Kripto", frame, ttl_seconds=-1)
    assert cache.get("BTCUSDT", "Kripto") is None
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT symbol FROM price_cache").fetchall() == [("THYAO",)]


@pytest.mark.asyncio
async def test_catalog_all_sixteen_periods_classify_short_history_and_keep_unknown_on_failure(
    tmp_path,
    monkeypatch,
):
    from infrastructure.persistence import crypto_tracker_display as display

    now = datetime(2026, 12, 20, tzinfo=UTC).timestamp()
    monkeypatch.setattr(warm, "time", lambda: now)
    monkeypatch.setattr(display, "time", lambda: now)
    monkeypatch.setattr(warm, "STARTUP_DELAY", 0)
    monkeypatch.setattr(warm, "GROUP_SPACING", 0)
    catalog = [f"COIN{i:02d}USDT" for i in range(31)]
    cache = display.CryptoTrackerDisplay(tmp_path)
    expected = len(catalog) * 16
    done = asyncio.Event()

    def source_bars(timeframe, count):
        start = datetime(2020, 1, 1, tzinfo=UTC)
        result = []
        for i in range(count):
            result.append({"time": start.isoformat(), "close": 100 + i})
            start = warm.bar_end(start, timeframe)
        return result

    class Gateway:
        async def symbol_catalog(self):
            return {"symbols": catalog}

        async def candles_many(self, symbol, requests):
            return {
                timeframe: source_bars(
                    timeframe, 4 if symbol == catalog[0] and timeframe == "2mo" else 20
                )
                for timeframe in requests
                if not (symbol == catalog[1] and timeframe == "2d")
            }

    async def publish(rows):
        cache.checkpoint(rows)
        known = len(cache.ranking(set(warm.NATIVE_TIMEFRAMES), now)) + len(
            cache.insufficient(set(warm.NATIVE_TIMEFRAMES), now)
        )
        if known == expected - 1:
            done.set()

    task = asyncio.create_task(warm.warm_crypto_catalog(Gateway(), cache, publish))
    try:
        await asyncio.wait_for(done.wait(), timeout=4)
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    restored = display.CryptoTrackerDisplay(tmp_path)
    restored.load()
    periods = set(warm.NATIVE_TIMEFRAMES)
    assert len(restored.ranking(periods, now)) == expected - 2
    assert restored.insufficient(periods, now) == {(catalog[0], "2M")}
    assert (catalog[1], "2D") not in restored.ranking(periods, now)
    cell = {"status": "capacity", "value": None}
    snapshot = {"observed_at": now, "rows": {catalog[0]: {"cells": {"2M": cell}}}}
    restored.enrich(snapshot)
    assert cell["status"] == "insufficient" and cell["closed_bars"] == 4
    assert "last" not in cell
    assert not restored.insufficient(periods, now + 86401)


@pytest.mark.asyncio
async def test_han_symbol_rest_history_requires_spot_catalog_and_no_stream(monkeypatch):
    from infrastructure.binance_market_gateway import BinanceMarketGateway, BinanceSymbolUnavailable
    from websocket_manager import normalize_stream_symbol

    pair = "\u725b\u6765USDT"
    gateway = BinanceMarketGateway()
    calls = []

    async def catalog():
        return {"metadata": {pair: {}}}

    async def request(path, params):
        calls.append(params["symbol"])
        return []

    monkeypatch.setattr(gateway, "symbol_catalog", catalog)
    monkeypatch.setattr(gateway, "_request", request)
    assert await gateway.native_klines(pair, "1d", 15) == []
    with pytest.raises(BinanceSymbolUnavailable):
        await gateway.native_klines("\u725bUSDT", "1d", 15)
    with pytest.raises(ValueError):
        normalize_stream_symbol(pair)
    assert calls == [pair]
