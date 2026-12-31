"""Cadence, reconciliation and shared worker budget for short Spot periods."""

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

from application.services import crypto_tracker_warmup as warm
from infrastructure.persistence import crypto_tracker_display as display

BOUNDARY = datetime(2026, 12, 21, 12, tzinfo=UTC).timestamp()


@pytest.mark.parametrize(("period", "timeframe"), [("2W", "2wk"), ("3W", "3wk")])
def test_developing_observation_never_satisfies_missing_close(period, timeframe, monkeypatch):
    monkeypatch.setattr(warm, "time", lambda: BOUNDARY + 2)
    group = {period: timeframe}
    current = {"kind": "candle", "received_at": BOUNDARY, "bar_time": BOUNDARY}
    cache = SimpleNamespace(rows={"BTCUSDT": {"cells": {period: current}}}, closed={})
    assert warm._due(cache.rows["BTCUSDT"], group, BOUNDARY) == group
    assert list(warm._schedule(["BTCUSDT"], cache, [group])) == [("BTCUSDT", group)]
    last = {"kind": "closed", "received_at": BOUNDARY, "bar_time": BOUNDARY - 21 * 86400}
    cache.closed["BTCUSDT"] = {"cells": {period: last}}
    assert not list(warm._schedule(["BTCUSDT"], cache, [group]))


def history(step, count, end=BOUNDARY):
    stamps = [end - i * step for i in range(count, 0, -1)]
    return [(stamp, stamp + step, 90 + (stamp // step * 7) % 23) for stamp in stamps]


@pytest.mark.parametrize(("period", "step"), warm.SHORT_SECONDS.items())
def test_closed_and_short_snapshots_wait_only_until_next_eligible_close(period, step):
    previous = {"kind": "closed", "bar_time": BOUNDARY - step, "received_at": BOUNDARY + 8}
    group = {period: period}
    row = {"cells": {period: previous}}
    short = {"insufficient": {period: {"closed_bars": 13, "received_at": BOUNDARY + 8}}}
    for record in (row, short):
        assert warm._due(record, group, BOUNDARY + step - 0.1) == {}
        assert warm._due(record, group, BOUNDARY + step) == group
    # A delayed response from the previous slot cannot mark the next close ready.
    previous["received_at"] = BOUNDARY + step + 2
    assert warm._due(row, group, BOUNDARY + step + 3) == group
    assert warm._due({}, group, BOUNDARY) == group
    daily = {"cells": {"1D": previous}}
    assert warm._due(daily, {"1D": "1d"}, BOUNDARY + 7200) == {}
    assert warm._due(daily, {"1D": "1d"}, BOUNDARY + 86400) == {"1D": "1d"}


@pytest.mark.parametrize(("period", "step"), warm.SHORT_SECONDS.items())
def test_incremental_results_equal_full_native_240_bar_rsi_and_reconcile(period, step):
    key = ("BTCUSDT", period)
    windows = {}
    seed = history(step, 240)
    assert warm._update_window(windows, key, seed, BOUNDARY, 241) is None
    for count, delta in [(1, 1), (2, 1), (6, 4)]:
        end = BOUNDARY + count * step
        full = history(step, 240, end)
        limit = windows[key].limit(step, end)
        assert limit == delta + 2
        tail = full[-(limit - 1) :]
        prices = warm._update_window(windows, key, tail, end, limit)
        assert list(prices) == [bar[2] for bar in full]
        assert warm._closed_rsi(tail, end, prices) == warm._closed_rsi(full, end)
    assert windows[key].limit(step, BOUNDARY + warm.REFRESH_SECONDS) == 241


@pytest.mark.parametrize("defect", ["gap", "revision", "early", "missing", "empty"])
def test_bad_incremental_response_invalidates_seed_without_a_false_short_result(defect):
    key = ("BTCUSDT", "15m")
    windows = {}
    seed = history(900, 240)
    warm._update_window(windows, key, seed, BOUNDARY, 241)
    cutoff = BOUNDARY + 1800
    tail = history(900, 3, cutoff)
    if defect == "gap":
        tail.pop(1)
    elif defect == "revision":
        tail[0] = (*tail[0][:2], 1000)
    elif defect == "early":
        tail.pop()
    elif defect == "missing":
        tail.pop(0)
    else:
        tail.clear()
    with pytest.raises(ValueError, match="discontinuous"):
        warm._update_window(windows, key, tail, cutoff, 4)
    assert not windows


def test_short_refresh_rejoins_a_long_cold_pass_without_starving_the_other_groups(monkeypatch):
    symbols = [f"COIN{i:03d}USDT" for i in range(542)]
    clock = BOUNDARY + 2
    monkeypatch.setattr(warm, "time", lambda: clock)
    cache = SimpleNamespace(rows={})
    jobs = warm._schedule(symbols, cache)
    work = [next(jobs) for _ in range(542 * 3)]
    for period in ("15m", "30m", "1D"):
        assert {s for s, g in work if period in g} == set(symbols)
    for s in symbols:
        cache.rows[s] = {
            "cells": {
                period: {"kind": "closed", "received_at": clock, "bar_time": BOUNDARY - step}
                for period, step in warm.SHORT_SECONDS.items()
            }
        }
    clock += 900
    resumed = [next(jobs) for _ in range(9)]
    assert sum("15m" in g for _, g in resumed) == 6
    assert not any("30m" in g for _, g in resumed)
    assert sum("1h" in g for _, g in resumed) == 3


@pytest.mark.asyncio
async def test_one_gateway_at_a_time_staggered_refresh_skips_open_candles(monkeypatch):
    clock = BOUNDARY + 2
    monkeypatch.setattr(warm, "time", lambda: clock)
    monkeypatch.setattr(warm, "STARTUP_DELAY", 0)
    monkeypatch.setattr(warm, "GROUP_SPACING", 0)
    monkeypatch.setattr(warm, "GROUPS", [{"15m": "15m"}, {"30m": "30m"}])
    monkeypatch.setattr(warm, "RETRY_SECONDS", 0)
    cache = SimpleNamespace(rows={})
    calls = []
    symbol = "BTCUSDT"
    done = asyncio.Event()

    class Gateway:
        async def symbol_catalog(self):
            return {"symbols": [symbol]}

        async def candles_many(self, name, limits):
            assert name == symbol and len(limits) == 1
            period, limit = next(iter(limits.items()))
            calls.append((period, limit))
            step = warm.SHORT_SECONDS[period]
            end = clock // step * step
            records = history(step, limit - 1, end) + [(end, end + step, 10000)]
            return {
                period: [
                    {"time": datetime.fromtimestamp(t, UTC).isoformat(), "close": v}
                    for t, _, v in records
                ]
            }

    async def publish(rows):
        nonlocal clock
        row = cache.rows.setdefault(symbol, {"cells": {}})
        assert not rows[symbol]["insufficient"]
        row["cells"].update(rows[symbol]["cells"])
        for period, step in warm.SHORT_SECONDS.items():
            end = clock // step * step
            expected = warm._closed_rsi(history(step, 240, end), clock)[0]
            assert row["cells"][period]["value"] == expected["value"]
            assert row["cells"][period]["bar_time"] == end - step
        if len(calls) >= 5:
            done.set()
        else:
            clock += 900

    worker = asyncio.create_task(warm.warm_crypto_catalog(Gateway(), cache, publish))
    try:
        await asyncio.wait_for(done.wait(), timeout=3)
    finally:
        worker.cancel()
        with pytest.raises(asyncio.CancelledError):
            await worker
    assert calls == [("15m", 241), ("30m", 241), ("15m", 3), ("15m", 3), ("30m", 3)]


@pytest.mark.parametrize("reverse", [True, False])
def test_simultaneous_close_and_next_open_survive_reload_without_moving_old_view(
    tmp_path, monkeypatch, reverse
):
    monkeypatch.setattr(display, "time", lambda: BOUNDARY)
    cache = display.CryptoTrackerDisplay(tmp_path)
    previous = cache.snapshot()
    closed = {"kind": "closed", "value": 35, "received_at": BOUNDARY, "bar_time": BOUNDARY - 900}
    forming = {"kind": "candle", "value": 65, "received_at": BOUNDARY, "bar_time": BOUNDARY}
    for point in (closed, forming) if reverse else (forming, closed):
        cache.checkpoint({"BTCUSDT": {"cells": {"15m": point}}})
    assert not previous.rows and not previous.closed
    restored = display.CryptoTrackerDisplay(tmp_path)
    restored.load()
    assert restored.rows["BTCUSDT"]["cells"]["15m"]["value"] == 65
    only = list(restored.closed_readings(["BTCUSDT"], ["15m"], BOUNDARY))
    assert len(only) == 1 and only[0][2]["value"] == 35


@pytest.mark.asyncio
async def test_flat_240_closes_have_a_persistent_explanation(monkeypatch, tmp_path):
    monkeypatch.setattr(warm, "time", lambda: BOUNDARY + 2)
    monkeypatch.setattr(display, "time", lambda: BOUNDARY + 2)
    monkeypatch.setattr(warm, "STARTUP_DELAY", 0)
    monkeypatch.setattr(warm, "GROUP_SPACING", 0)
    monkeypatch.setattr(warm, "GROUPS", [{"15m": "15m"}])
    bars = [
        {"time": datetime.fromtimestamp(t, UTC).isoformat(), "close": 100}
        for t, _, _ in history(900, 240)
    ]
    gateway = SimpleNamespace(
        symbol_catalog=AsyncMock(return_value={"symbols": ["BTCUSDT"]}),
        candles_many=AsyncMock(return_value={"15m": bars}),
    )
    cache = display.CryptoTrackerDisplay(tmp_path)
    done = asyncio.Event()

    async def save(rows):
        cache.checkpoint(rows)
        done.set()

    task = asyncio.create_task(warm.warm_crypto_catalog(gateway, cache, save))
    try:
        await asyncio.wait_for(done.wait(), timeout=2)
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    restored = display.CryptoTrackerDisplay(tmp_path)
    restored.load()
    cell = {"value": None, "status": "waiting"}
    restored.enrich({"observed_at": BOUNDARY + 2, "rows": {"BTCUSDT": {"cells": {"15m": cell}}}})
    assert cell["status"] == "insufficient" and cell["closed_bars"] == 240
    assert cell["closed_reason"] == "constant_series"
    assert not list(restored.closed_readings(["BTCUSDT"], ["15m"], BOUNDARY + 2))


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [418, 429])
async def test_gateway_blocks_queued_calls_until_retry_after(monkeypatch, status):
    from infrastructure import binance_market_gateway as market

    clock = BOUNDARY
    monkeypatch.setattr(market, "monotonic", lambda: clock)
    gateway = market.BinanceMarketGateway()
    arrived = asyncio.Event()
    entered = []

    async def mock(request):
        entered.append(clock)
        if len(entered) == 4:
            arrived.set()
        await arrived.wait()
        delay = "120" if len(entered) == 4 and request.url.params["symbol"] == "AUSDT" else "10"
        return httpx.Response(status, headers={"Retry-After": delay})

    gateway._client = httpx.AsyncClient(
        base_url="https://example.test", transport=httpx.MockTransport(mock)
    )
    try:
        pending = [gateway.candles(f"{s}USDT", "15m", 1) for s in "ABCDEFGH"]
        outcomes = await asyncio.wait_for(asyncio.gather(*pending, return_exceptions=True), 3)
        assert all(isinstance(result, market.BinanceUnavailable) for result in outcomes)
        assert len(entered) == 4 and gateway.retry_in == 120
        clock += 119.9
        with pytest.raises(market.BinanceUnavailable):
            await gateway.candles("BTCUSDT", "1m", 1)
        assert len(entered) == 4
        clock += 0.1
        with pytest.raises(market.BinanceUnavailable):
            await gateway.candles("BTCUSDT", "1m", 1)
        assert entered == [BOUNDARY] * 4 + [BOUNDARY + 120]
    finally:
        await gateway.close()


@pytest.mark.asyncio
async def test_unapproved_warmup_has_no_network_or_checkpoint(monkeypatch):
    from infrastructure.providers.market_registry import market_providers
    from infrastructure.providers.market_rights import MarketRights

    monkeypatch.setattr(market_providers, "rights", MarketRights())
    monkeypatch.setattr(warm, "STARTUP_DELAY", 0)
    gateway = SimpleNamespace(symbol_catalog=AsyncMock(), candles_many=AsyncMock())
    publish = AsyncMock()
    await asyncio.wait_for(warm.warm_crypto_catalog(gateway, SimpleNamespace(rows={}), publish), 2)
    gateway.symbol_catalog.assert_not_called()
    gateway.candles_many.assert_not_called()
    publish.assert_not_called()
