"""Cadence, reconciliation and shared worker budget for short Spot periods."""

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest

from application.services import crypto_tracker_warmup as warm

BOUNDARY = datetime(2026, 12, 21, 12, tzinfo=UTC).timestamp()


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
