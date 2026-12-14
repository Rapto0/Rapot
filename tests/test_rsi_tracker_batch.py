"""Bounded tracker preparation shares the native batch and rejects stale results."""

from dataclasses import replace
from types import SimpleNamespace

import pytest

from application.services.custom_indicator_data import CustomIndicatorData, Native, native_bars
from application.services.rsi_tracker import (
    HISTORY_BARS,
    IDLE_SEED_SECONDS,
    MAX_IDLE_SEEDS,
    NATIVE_TIMEFRAMES,
    RsiTrackerData,
    TrackerSeed,
)
from tests.test_custom_indicator_batch_data import BatchProvider
from tests.test_custom_indicator_data import NOW, Provider, frame


def tracker(provider=None, symbols=("THYAO",)):
    clock = [NOW + 0.2]
    provider = provider or BatchProvider()
    provider.data = frame(count=HISTORY_BARS)
    service = CustomIndicatorData(provider=provider, clock=lambda: clock[0])
    service.tracker_snapshot("tab", "BIST", symbols, tuple(NATIVE_TIMEFRAMES))
    service._sync_live()
    service.live._connection = SimpleNamespace(connected=True)
    for symbol in symbols:
        for tf in NATIVE_TIMEFRAMES.values():
            bars = native_bars(frame(tf, HISTORY_BARS), tf, "BIST", clock[0])
            service.live._buckets[("BIST", symbol, tf)] = (bars[-2:], clock[0])
    return clock, provider, service


def test_tracker_reuses_cache_then_batches_at_most_ten_frames_for_one_symbol():
    clock, provider, service = tracker(symbols=("THYAO", "GARAN"))
    key = ("BIST", "THYAO", "1D")
    bars = native_bars(provider.data, "1D", "BIST", clock[0])
    service._native[key] = Native(bars, clock[0], HISTORY_BARS, "cached", 1)
    service._tracker_history_step()
    assert len(provider.batches) == 1 and not provider.calls
    symbol, exchange, requests = provider.batches[0]
    assert (symbol, exchange) == ("THYAO", "BIST")
    assert len(requests) == 10 and "1D" not in requests
    assert set(requests.values()) == {HISTORY_BARS}
    assert len(service.tracker.seeds) == 11
    service._tracker_history_step()
    assert len(provider.batches) == 1
    clock[0] += 2
    service._tracker_history_step()
    assert len(provider.batches[1][2]) == 5
    assert len(service.tracker.seeds) == 16
    clock[0] += 2
    service._tracker_history_step()
    assert provider.batches[2][0] == "GARAN"
    assert len(provider.batches[2][2]) == 10


def test_provider_without_batch_support_fetches_only_one_frame_per_turn():
    clock, provider, service = tracker(Provider())
    service._tracker_history_step()
    assert len(provider.calls) == len(service.tracker.seeds) == 1
    service._tracker_history_step()
    assert len(provider.calls) == 1
    clock[0] += 2
    service._tracker_history_step()
    assert len(provider.calls) == len(service.tracker.seeds) == 2


def test_cached_later_row_is_ready_before_the_first_provider_request():
    clock, provider, service = tracker(symbols=("THYAO", "GARAN"))
    key = ("BIST", "GARAN", "1D")
    bars = native_bars(provider.data, "1D", "BIST", clock[0])
    service._native[key] = Native(bars, clock[0], HISTORY_BARS, "cached", 1)
    published_before_request = []

    def inspect_later_row():
        row = service.tracker_snapshot("tab", "BIST", ["THYAO", "GARAN"], tuple(NATIVE_TIMEFRAMES))[
            "rows"
        ]["GARAN"]
        published_before_request.append(row["cells"]["1D"]["status"])

    provider.hook = inspect_later_row
    service._tracker_history_step()

    assert published_before_request == ["candle"]
    assert len(provider.batches) == 1
    assert provider.batches[0][0] == "THYAO"


def test_crypto_opening_batch_prepares_unseeded_rows_before_filling_existing_rows():
    provider = BatchProvider()
    clock = [NOW + 0.2]
    service = CustomIndicatorData(provider=provider, clock=lambda: clock[0])
    symbols = ("BTCUSDT", "ETHUSDT", "SOLUSDT", "ADAUSDT", "XRPUSDT", "BNBUSDT")
    service.tracker_snapshot("tab", "Kripto", symbols, ["1D", "2D"])
    service._sync_live()
    service.live._connection = SimpleNamespace(connected=True)
    daily = frame("1D", HISTORY_BARS, "Kripto")
    bars = native_bars(daily, "1D", "Kripto", clock[0])
    for symbol in symbols:
        service.live._buckets[("Kripto", symbol, "1D")] = (bars[-2:], clock[0])
    opening = []

    def open_history(requests, bars_requested):
        assert bars_requested == HISTORY_BARS
        opening.append(requests)
        return dict.fromkeys(requests, daily)

    provider.tracker_opening_history = open_history
    service.tracker.install(("Kripto", "BTCUSDT", "1D"), TrackerSeed.build(bars, 1, clock[0]))
    service._tracker_history_step()
    assert list(opening[0]) == list(symbols[1:5])
    clock[0] += 2
    service._tracker_history_step()
    assert list(opening[1]) == [symbols[-1]]
    assert len(service.tracker.seeds) == len(symbols)
    assert not provider.batches


def test_revisited_page_keeps_its_saved_seeds_when_departing_page_is_full():
    tracker_data = RsiTrackerData()
    now = NOW
    keys = [
        {("Kripto", f"{prefix}{i}USDT", tf) for i in range(25) for tf in NATIVE_TIMEFRAMES.values()}
        for prefix in ("A", "B")
    ]
    bars = native_bars(frame("1D", HISTORY_BARS, "Kripto"), "1D", "Kripto", now)
    seed = TrackerSeed.build(bars, 1, now)
    tracker_data.seeds = dict.fromkeys(keys[0], seed)
    tracker_data.prune(keys[1], now)
    tracker_data.seeds = dict.fromkeys(keys[1], seed)
    tracker_data.prune(keys[0], now + 300)
    assert len(tracker_data._idle_seeds) == MAX_IDLE_SEEDS
    assert set(tracker_data._idle_seeds) == keys[0]
    assert tracker_data.restore_seed(next(iter(keys[0])), bars[-2:], 1, now + 300) is seed


@pytest.mark.parametrize("change", ("none", "open-candle", "expired", "revision", "epoch", "gap"))
def test_returning_to_page_reuses_only_recent_validated_seed(change):
    clock, provider, service = tracker()
    key = ("BIST", "THYAO", "1D")
    service._tracker_history_step()
    seed = service.tracker.seeds[key]
    pair, _ = service.live._buckets[key]

    service.tracker_snapshot("tab", "BIST", ["GARAN"], ["1D"])
    service._sync_live()
    assert key not in service.tracker.seeds
    assert key not in service.live._tracker_wanted
    assert key not in service.live._buckets

    clock[0] += IDLE_SEED_SECONDS if change == "expired" else 2
    if change == "revision":
        pair = replace(pair[0], close=pair[0].close + 1), pair[1]
    elif change == "open-candle":
        pair = pair[0], replace(pair[1], close=pair[1].close + 1)
    elif change == "epoch":
        provider.generation += 1
    elif change == "gap":
        service.live_gap("connection lost")

    service.tracker_snapshot("tab", "BIST", ["THYAO"], ["1D"])
    service._sync_live()
    service.live._buckets[key] = (pair, clock[0])
    row = service.tracker_snapshot("tab", "BIST", ["THYAO"], ["1D"])["rows"]["THYAO"]
    assert row["price"] is None
    if change in {"none", "open-candle"}:
        assert row["cells"]["1D"]["status"] == "candle"
        assert row["cells"]["1D"]["value"] == seed.state.value(pair[-1].close)
        assert service.tracker.seeds[key] is seed
        service._tracker_history_step()
        assert len(provider.batches) == 1
    else:
        assert row["cells"]["1D"]["status"] == "waiting"
        assert key not in service.tracker.seeds


@pytest.mark.parametrize(
    "race", ("epoch", "connection", "disconnect", "lease", "publication", "pause", "stop")
)
def test_batch_cannot_publish_after_account_connection_lease_or_continuity_change(race):
    _, provider, service = tracker()

    def changed():
        if race == "epoch":
            provider.generation += 1
        elif race == "connection":
            service.live._connection = SimpleNamespace(connected=True)
        elif race == "disconnect":
            service.live._connection.connected = False
        elif race == "lease":
            service.tracker.views.clear()
        elif race == "publication":
            service._publication_members[("BIST", "THYAO")] = 1
        elif race == "pause":
            provider.native_enabled = False
        else:
            service._stop.set()

    provider.hook = changed
    service._tracker_history_step()
    assert len(provider.batches) == 1
    assert not service.tracker.seeds


def test_native_witness_is_rechecked_separately_for_each_returned_timeframe():
    _, provider, service = tracker()
    changed_key = ("BIST", "THYAO", "1D")

    def changed():
        pair, timestamp = service.live._buckets[changed_key]
        service.live._buckets[changed_key] = (
            (replace(pair[0], close=pair[0].close + 1), pair[1]),
            timestamp,
        )

    provider.hook = changed
    service._tracker_history_step()
    assert changed_key not in service.tracker.seeds
    assert changed_key in service.tracker.retry
    assert len(service.tracker.seeds) == 9


def test_failed_batch_is_backed_off_without_serial_provider_fallback():
    clock, provider, service = tracker()

    def failed():
        raise TimeoutError("provider unavailable")

    provider.hook = failed
    service._tracker_history_step()
    assert not service.tracker.seeds and not provider.calls
    assert len(service.tracker.retry) == 10
    assert all(retry > clock[0] for retry in service.tracker.retry.values())
    service._tracker_history_step()
    assert len(provider.batches) == 1


def test_invalid_frame_does_not_prevent_other_valid_frames_from_preparing():
    _, provider, service = tracker()
    original = provider._frame

    def bad_frame(tf):
        result = original(tf)
        if tf == "1D":
            result.attrs["native_timeframe"] = "2D"
        return result

    provider._frame = bad_frame
    service._tracker_history_step()
    assert len(service.tracker.seeds) == 9
    assert ("BIST", "THYAO", "1D") in service.tracker.retry


def test_busy_alarm_preparation_still_services_visible_page_after_each_alarm(monkeypatch):
    _, _, service = tracker()
    calls = []

    def next_job():
        service._turn += 1
        return ("alarm",)

    def page():
        calls.append("page")
        if len(calls) == 6:
            service._stop.set()

    monkeypatch.setattr(service, "_next_job", next_job)
    monkeypatch.setattr(service, "process", lambda job: calls.append(job))
    monkeypatch.setattr(service, "_tracker_history_step", page)
    service._loop()
    assert calls == ["alarm", "page"] * 3
