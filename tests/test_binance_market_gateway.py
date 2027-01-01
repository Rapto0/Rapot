import asyncio
from datetime import UTC, datetime
from queue import Empty

import httpx
import pytest

from api.realtime import TickerSubscriptions
from application.services import alarm_notifications
from infrastructure.binance_market_gateway import BinanceMarketGateway, BinanceUnavailable
from infrastructure.providers.binance_native_indicators import (
    BinanceNativeIndicatorProvider,
)
from websocket_manager import BinanceWebSocketManager


@pytest.mark.asyncio
async def test_daily_witnesses_share_one_request_and_wait_for_current_stream_bar(monkeypatch):
    gateway = BinanceMarketGateway()
    provider = BinanceNativeIndicatorProvider(gateway, asyncio.get_running_loop())
    events = []
    stream = provider.create_custom_indicator_stream(events.append)
    monkeypatch.setattr(type(stream), "connected", property(lambda self: True))
    key = ("BTCUSDT", "1d")
    daily, derived = ("Kripto", key[0], "1D"), ("Kripto", key[0], "2D")
    stream.targets[key] = {daily: 1, derived: 2}
    stream.latest_opens[key] = int(datetime(2026, 12, 12, tzinfo=UTC).timestamp() * 1000)
    calls = []

    def point(day):
        return {"time": f"2026-12-{day:02}", "open": 10, "high": 12, "low": 9, "close": 11}

    async def retrieve(symbol, requests):
        calls.append((symbol, requests))
        return {"1d": [point(11), point(12)], "2d": [point(8), point(10)]}

    monkeypatch.setattr(gateway, "candles_many", retrieve)
    stream.pending.add(key)
    await stream._seed_pairs(key, {"1d": daily, "2d": derived})
    assert calls == [(key[0], {"1d": 2, "2d": 2})]
    assert [event["key"] for event in events] == [daily]
    assert derived in stream.retry_at and not stream.pending
    stream.closed = True
    await stream._release()


def row(stamp):
    return [stamp, "10", "12", "9", "11", "0.125"]


@pytest.mark.asyncio
async def test_catalog_requests_trading_spot_and_keeps_usdt_tick_metadata(monkeypatch):
    gateway = BinanceMarketGateway()
    calls = []

    async def request(path, params):
        calls.append((path, params))
        spot = {
            "symbol": "BTCUSDT",
            "baseAsset": "BTC",
            "quoteAsset": "USDT",
            "status": "TRADING",
            "isSpotTradingAllowed": True,
            "filters": [{"filterType": "PRICE_FILTER", "tickSize": "0.01000000"}],
        }
        return {"symbols": [spot, {**spot, "symbol": "BTCUSDC", "quoteAsset": "USDC"}]}

    monkeypatch.setattr(gateway, "_request", request)
    catalog = await gateway.symbol_catalog()
    assert await gateway.symbol_catalog() is catalog
    assert calls == [
        (
            "/api/v3/exchangeInfo",
            {"permissions": "SPOT", "showPermissionSets": "false", "symbolStatus": "TRADING"},
        )
    ]
    assert catalog == {
        "count": 1,
        "symbols": ["BTCUSDT"],
        "metadata": {
            "BTCUSDT": {"baseAsset": "BTC", "quoteAsset": "USDT", "tickSize": "0.01000000"}
        },
    }


@pytest.mark.asyncio
@pytest.mark.parametrize("tf", ["1m", "5m", "1h", "1d", "1wk", "1mo"])
async def test_historical_pages_are_bounded_and_exclusive(monkeypatch, tf):
    gateway = BinanceMarketGateway()
    calls = []
    limit = 1002
    before = 1_800_000_000_000

    async def request(path, params):
        calls.append(dict(params))
        end = params["endTime"]
        assert path == "/api/v3/klines" and params["limit"] <= 1000
        return [row(end + 1 - step * 60000) for step in range(params["limit"], 0, -1)]

    monkeypatch.setattr(gateway, "_request", request)
    bars = await gateway.candles("BTCUSDT", tf, limit, before)
    assert len(bars) == limit
    assert calls[0]["interval"] == {"1wk": "1w", "1mo": "1M"}.get(tf, tf)
    assert [p["limit"] for p in calls] == [1000, 2]
    assert calls[0]["endTime"] == before - 1
    assert calls[1]["endTime"] == before - 1000 * 60000 - 1
    assert bars[-1]["volume"] == 0.125


@pytest.mark.asyncio
async def test_multiday_history_handles_partial_left_boundary_and_fractional_volume(monkeypatch):
    gateway = BinanceMarketGateway()
    day = 86_400_000

    async def request(path, params):
        assert params["limit"] == 5
        return [row(i * day) for i in range(1, 6)]

    monkeypatch.setattr(gateway, "_request", request)
    bars = await gateway.candles("BTCUSDT", "2d", 2)
    assert [bar["time"] for bar in bars] == ["1970-01-03", "1970-01-05"]
    assert [bar["volume"] for bar in bars] == [0.25, 0.25]


@pytest.mark.asyncio
async def test_requested_daily_and_derived_intervals_share_native_pages(monkeypatch):
    gateway = BinanceMarketGateway()
    calls = []
    day = 86_400_000

    async def request(path, params):
        calls.append((path, params["interval"], params["limit"]))
        if params["interval"] == "1w":
            raise BinanceUnavailable("Unavailable fixture")
        return [row(i * day) for i in range(1, 1 + params["limit"])]

    monkeypatch.setattr(gateway, "_request", request)
    views = await gateway.candles_many("BTCUSDT", {"1d": 3, "2d": 3, "4d": 3, "1wk": 3})
    assert calls == [("/api/v3/klines", "1d", 15), ("/api/v3/klines", "1w", 3)]
    assert list(views) == ["1d", "2d", "4d"]
    assert [len(rows) for rows in views.values()] == [3, 3, 3]
    assert [rows[-1]["volume"] for rows in views.values()] == [0.125, 0.25, 0.5]


@pytest.mark.asyncio
async def test_upstream_rate_limit_is_shared_across_symbols():
    gateway = BinanceMarketGateway()
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(429, headers={"Retry-After": "10"})

    gateway._client = httpx.AsyncClient(
        base_url="https://example.test", transport=httpx.MockTransport(handler)
    )
    try:
        for symbol in ("BTCUSDT", "ETHUSDT"):
            with pytest.raises(BinanceUnavailable):
                await gateway.candles(symbol, "1m", 1)
        assert len(calls) == 1
    finally:
        await gateway.close()


@pytest.mark.asyncio
async def test_memory_quote_and_sparkline_preserve_exchange_time():
    stream = BinanceWebSocketManager()
    gateway = BinanceMarketGateway(stream)
    stamp = int(datetime.now(UTC).timestamp()) * 1000
    for price, delta in [(100, 0), (110, 0), (99, -5000)]:
        await stream._handle_payload(
            {"s": "BTCUSDT", "c": price, "o": 100, "E": stamp + delta}, "!miniTicker@arr"
        )
    assert stream.btc_history()[-1]["value"] == 110
    assert len(stream.btc_history()) == 1
    assert gateway.metrics(["BTCUSDT"])["BTCUSDT"]["change_pct"] == 10
    await stream._handle_payload({"s": "ETHUSDT", "c": 2, "E": stamp - 100000}, "!miniTicker@arr")
    assert gateway.metrics(["ETHUSDT"]) == {}


def test_subscription_buffers_are_bounded_and_drop_removed_symbols():
    hub = TickerSubscriptions()
    left, right = object(), object()
    hub.select(left, set(), {"BTCUSDT"})
    hub.select(right, set(), {"ETHUSDT"})
    for price in range(100):
        hub.publish({"symbol": "BTCUSDT", "price": price})
    assert hub.pending[left] == {"BTCUSDT": {"symbol": "BTCUSDT", "price": 99}}
    assert hub.pending[right] == {}
    hub.select(left, {"BTCUSDT"}, set())
    assert not hub.pending[left] and "BTCUSDT" not in hub.members


def test_alarm_delivery_is_scoped_to_the_owner():
    alice = alarm_notifications.subscribe("alice")
    bob = alarm_notifications.subscribe("bob")
    try:
        alarm_notifications.publish("alice", {"id": 17})
        assert alice.get_nowait() == {"id": 17}
        with pytest.raises(Empty):
            bob.get_nowait()
    finally:
        alarm_notifications.unsubscribe("alice", alice)
        alarm_notifications.unsubscribe("bob", bob)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "bad", [[1, 10, 8, 9, 11, 0], [1, 10, 12, 9, 11, -1], [1, 10], {"error": "bad"}]
)
async def test_corrupt_upstream_bars_do_not_reach_charts_or_alarms(monkeypatch, bad):
    gateway = BinanceMarketGateway()

    async def request(path, params):
        return [bad]

    monkeypatch.setattr(gateway, "_request", request)
    with pytest.raises(BinanceUnavailable):
        await gateway.candles("BTCUSDT", "1d", 1)


@pytest.mark.parametrize("year", [2025, 2026, 2027, 2028])
@pytest.mark.parametrize("period", ["2d", "3d", "4d", "5d", "6d", "2wk", "3wk"])
def test_year_anchored_group_and_close_are_consistent(year, period):
    from datetime import timedelta

    from application.services.crypto_tracker_warmup import bar_end
    from infrastructure.binance_market_gateway import candle_interval, group_start

    unit, factor = candle_interval(period)
    first = datetime(year, 1, 1, tzinfo=UTC)
    if unit == "1w":
        first += timedelta(days=(-first.weekday()) % 7)
    stamp = int(first.timestamp() * 1000)
    assert group_start(stamp, unit, factor) == stamp
    prev = group_start(stamp - (7 if unit == "1w" else 1) * 86400000, unit, factor)
    assert bar_end(datetime.fromtimestamp(prev / 1000, UTC), period) == first


@pytest.mark.asyncio
async def test_daily_seed_two_pages_include_three_and_six_day(monkeypatch):
    gateway = BinanceMarketGateway()
    calls = []

    async def request(path, params):
        calls.append((params["interval"], params["limit"]))
        stop = params.get("endTime", int(datetime(2027, 1, 1, tzinfo=UTC).timestamp() * 1000)) + 1
        return [row((stop // 86400000 - i) * 86400000) for i in reversed(range(params["limit"]))]

    monkeypatch.setattr(gateway, "_request", request)
    views = await gateway.candles_many("BTCUSDT", {"3d": 241, "6d": 241})
    assert calls == [("1d", 1000), ("1d", 451)]
    for bars in views.values():
        assert len(bars) == 241 and bars[-1]["time"] == "2027-01-01"


def test_tracker_uses_five_base_groups_without_weakening_continuity():
    from application.services.crypto_tracker_warmup import _groups
    from infrastructure.binance_market_gateway import tracker_interval

    groups = _groups(tracker_interval)
    assert len(groups) == 5 and sum(map(len, groups)) == 16
    assert {"1D", "2D", "3D", "4D", "5D", "6D"} == set(groups[0])
    with pytest.raises(BinanceUnavailable):
        BinanceMarketGateway._aggregate([[row(1800000), row(900000)]], "15m", 2, 2, None)
    with pytest.raises(BinanceUnavailable):
        BinanceMarketGateway._aggregate([[row(0), row(0)]], "15m", 2, 2, None)
    partial_left = BinanceMarketGateway._aggregate(
        [[row(900000), row(1800000), row(2700000)]], "15m", 2, 2, None
    )
    assert len(partial_left) == 1 and partial_left[0]["volume"] == 0.25


@pytest.mark.asyncio
async def test_exchange_maintenance_gap_does_not_wipe_period_group(monkeypatch):
    gateway = BinanceMarketGateway()
    day = 86_400_000

    async def request(path, params):
        # Simulate a 1-day historical halt (day 5 omitted) inside a multi-day batch.
        stamps = [i * day for i in range(1, 20) if i != 5]
        return [row(stamp) for stamp in stamps[-params["limit"] :]]

    monkeypatch.setattr(gateway, "_request", request)
    views = await gateway.candles_many("BTCUSDT", {"1d": 5, "2d": 5, "3d": 4, "6d": 2})
    assert set(views) == {"1d", "2d", "3d", "6d"}
    assert all(len(bars) >= 2 for bars in views.values())


@pytest.mark.asyncio
async def test_true_listing_partial_derived_bar_is_preserved_like_tradingview(monkeypatch):
    gateway = BinanceMarketGateway()
    day = 86_400_000
    # Coin listed on 2026-01-02 (mid-3D group [Jan 1..3]) and traded for 44 days -> 15 3D bars!
    t_start = int(datetime(2026, 1, 2, tzinfo=UTC).timestamp() * 1000)
    listing_rows = [row(t_start + i * day) for i in range(44)]

    async def request(path, params):
        # Exchange returns fewer bars than requested (exhausted back to listing date).
        return listing_rows[-params["limit"] :]

    monkeypatch.setattr(gateway, "_request", request)
    bars_3d = await gateway.candles("NEWCOINUSDT", "3d", 241)
    assert bars_3d[0]["time"] == "2026-01-01"
    assert len(bars_3d) == 15

    # Also verify candles_many keeps the listing bar for 3d while still dropping truncated windows.
    views = await gateway.candles_many("NEWCOINUSDT", {"1d": 241, "3d": 241}, tracker=True)
    assert views["3d"][0]["time"] == "2026-01-01" and len(views["3d"]) == 15
