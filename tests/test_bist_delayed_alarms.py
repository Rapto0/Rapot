"""Delayed market event acceptance. All notifications are disabled."""

import json
import math
import sqlite3
import zlib
from contextlib import closing
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from application.services.advanced_alarm_conditions import prepare_condition
from application.services.advanced_alarm_service import AdvancedAlarmEngine
from application.services.bist_delayed_alarms import DelayedBistAlarms
from infrastructure.providers.bist_archive import BistArchive
from infrastructure.providers.bist_delayed import daily_tail
from infrastructure.repositories import advanced_alarm_repository as repo
from tests import test_advanced_alarm_market_data as fixtures
from tests.test_advanced_alarm_backend import payload

END = datetime(2026, 12, 29, 9, 0, tzinfo=UTC).timestamp()


def candle(day, price):
    return {
        "time": day,
        "open": price,
        "high": price + 1,
        "low": price - 1,
        "close": price,
        "volume": None,
    }


def observe(store, end, price):
    day = datetime.fromtimestamp(end, UTC).date().isoformat()
    store.intraday["THYAO"] = {
        "end": end,
        "date": day,
        "received": end + 900,
        "today": candle(day, price),
    }


@pytest.fixture
def store():
    dates = [
        datetime(2026, 12, 29, tzinfo=UTC).date() - timedelta(days=i) for i in range(3200, 0, -1)
    ]
    history = [
        candle(d.isoformat(), 100 + math.sin(i / 4) * 10)
        for i, d in enumerate(dates)
        if d.weekday() < 5
    ]
    result = SimpleNamespace(
        records={"THYAO": {"date": "2026-12-28"}},
        intraday={},
        daily=lambda _: history.copy(),
        permits=lambda purpose: purpose == "alarm",
    )
    observe(result, END, 99)
    return result


def sample(feed, rule, now):
    return feed.snapshot(
        dict(rule, id=1), "THYAO", prepare_condition(rule["condition"], rule["timeframe"]), now
    )


@pytest.mark.parametrize(
    "tf,study", [("1d", None), ("1wk", None), ("1d", "htf_rsi_score"), ("1d", "smi_votes")]
)
def test_active_indicator_families(store, tf, study):
    feed = DelayedBistAlarms(store)
    ref = (
        {"field": "custom", "indicator": study, "output": "any_signal", "inputs": {}}
        if study
        else {"field": "rsi", "period": 14}
    )
    rule = payload(timeframe=tf, condition={"op": "lte", "left": ref, "right": 25})
    first = sample(feed, rule, END + 900)
    assert first["ready"], first
    observe(store, END + 900, 109)
    second = sample(feed, rule, END + 1800)
    assert second["ready"] and second["continuity_id"] == first["continuity_id"]
    assert first["bar_time"] == second["bar_time"]
    if not study:
        assert 0 <= first["value"] < second["value"] <= 100
    store.daily = lambda _: []
    store.records["THYAO"] = {"date": "2026-12-25"}
    assert not sample(feed, rule, END + 1800)["ready"]


def test_age_gap_and_replay(store):
    rule = payload(timeframe="1d")
    feed = DelayedBistAlarms(store)
    assert not sample(feed, rule, END + 899)["ready"]
    first = sample(feed, rule, END + 900)
    assert first["ready"] and not first["matched"]
    assert sample(feed, rule, END + 1000) == first
    assert not sample(feed, rule, END + 3601)["ready"]
    observe(store, END + 3600, 101)
    other = sample(feed, rule, END + 4500)
    assert other["matched"] and other["continuity_id"] != first["continuity_id"]


def test_permissions_pause_and_resume_reported_by_market_and_scheduler(store, tmp_path):
    hub = fixtures.hub.__wrapped__(tmp_path)
    hub._provider.bist_unavailable = lambda: True
    hub._delayed = DelayedBistAlarms(store)
    hub._running = True
    store.permits = lambda _: False
    status = hub.status()
    assert status["state"] == "rights_pending" and "kaynak izni" in status["message"]
    assert status["delayed"]["permitted"] is False
    assert status["delayed"]["cached_symbols"] == 0
    assert hub.bist_source_paused() and not hub.delayed_bist_enabled()
    store.permits = lambda purpose: purpose == "alarm"
    assert hub.status()["state"] == "delayed"
    assert not hub.bist_source_paused() and hub.delayed_bist_enabled()


def test_actual_engine_durable_event_no_delivery(store, tmp_path):
    hub = fixtures.hub.__wrapped__(tmp_path)
    hub._provider.bist_unavailable = lambda: True
    hub._delayed = DelayedBistAlarms(store)
    now = [END + 900]
    engine = AdvancedAlarmEngine(
        hub, clock=lambda: now[0], wall_clock=lambda: datetime.fromtimestamp(now[0], UTC)
    )
    repo.save_rule("admin", payload(timeframe="1d", mode="once_per_bar"))
    for i, price in enumerate([99, 101, 99, 103]):
        end = END + i * 900
        now[0] = end + 900
        observe(store, end, price)
        engine.tick()
        engine.tick()
    events = repo.events("admin")["events"]
    assert len(events) == 1 and events[0]["value"] == 101
    assert not hub._provider.calls


def test_tail_requires_later_witness_and_unadjusted_overlap():
    raw = [[END - 9 * 3600 - i * 86400, 99, 101, 98, 100] for i in [4, 1, 0]]
    data = {"d": [[int(r[0]), *r[1:]] for r in raw]}
    prior = {"date": "2026-12-25", "last_price": {"value": 100}}
    assert [r["time"] for r in daily_tail(data, prior, END)] == ["2026-12-28"]
    assert not daily_tail({"d": data["d"][:-1]}, prior, END)
    prior["last_price"]["value"] = 90
    assert not daily_tail(data, prior, END)


def test_preserve_seed_and_reopen_delayed_daily_archive(store, tmp_path, monkeypatch):
    from application.services.server_alarm_evaluator import PublicAlarmDataProvider, _closed_bars
    from infrastructure.providers.market_registry import market_providers
    from settings import settings

    archive = BistArchive(tmp_path / "cache.sqlite3")
    rows = store.daily("THYAO")
    original = {"date": "2026-12-25", "csv_through": "2026-12-18"}
    with closing(sqlite3.connect(archive.path)) as db, db:
        db.execute("CREATE TABLE records(symbol TEXT PRIMARY KEY,summary TEXT,bars BLOB)")
        db.execute("CREATE TABLE meta(etag TEXT)")
        db.execute("INSERT INTO meta VALUES('tag')")
        for symbol in ["THYAO", "DOAS"]:
            db.execute(
                "INSERT INTO records VALUES(?,?,?)",
                (symbol, json.dumps(original), zlib.compress(json.dumps(rows[:-1]).encode())),
            )
    archive.load()
    archive.extend_daily({"THYAO": ("2026-12-25", rows[-1:])}, END)
    assert archive.daily("THYAO") == rows
    assert archive.records["THYAO"]["csv_through"] == original["csv_through"]
    assert archive.records["DOAS"] == original and archive.etag == "tag"
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(market_providers, "bist_archive", archive)
    frame = PublicAlarmDataProvider().fetch_bars(symbol="THYAO", market_type="BIST", timeframe="1d")
    closed = _closed_bars(
        frame, market_type="BIST", timeframe="1d", now=datetime.fromtimestamp(END, UTC)
    )
    assert closed.Close.iloc[-1] == rows[-1]["close"] and closed.Volume.isna().all()


def test_consecutive_session_rollover_and_missing_slot(store):
    feed = DelayedBistAlarms(store)
    rule = payload(timeframe="1d", mode="once_per_bar")
    last = END + 6 * 3600
    observe(store, last, 99)
    first = sample(feed, rule, last + 900)
    state, event = AdvancedAlarmEngine._evaluate(
        rule, first, None, datetime.fromtimestamp(last + 900, UTC)
    )
    assert state["ready"] and not event
    off = sample(feed, rule, last + 7200)
    held, event = AdvancedAlarmEngine._evaluate(
        rule, off, state, datetime.fromtimestamp(last + 7200, UTC)
    )
    assert not off["ready"] and not event and held == state
    next_open = last + 16 * 3600 + 900
    store.records["THYAO"] = {"date": "2026-12-29"}
    observe(store, next_open, 105)
    result = sample(feed, rule, next_open + 900)
    state, event = AdvancedAlarmEngine._evaluate(
        rule, result, held, datetime.fromtimestamp(next_open + 900, UTC)
    )
    assert event and event["value"] == 105
    observe(store, next_open + 1800, 110)
    assert sample(feed, rule, next_open + 2700)["continuity_id"] == result["continuity_id"]


def test_first_real_crossing_and_completed_quarter_hour(store):
    feed = DelayedBistAlarms(store)
    rule = payload(
        trigger="bar_close",
        timeframe="15m",
        condition={"op": "crossed_above", "left": {"field": "price"}, "right": 100},
    )
    rows = []
    for i, price in enumerate([99, 101]):
        end = END + i * 900
        observe(store, end, price)
        rows.append(
            [
                datetime.fromtimestamp(end - 900, UTC).isoformat(),
                price,
                price + 1,
                price - 1,
                price,
                None,
            ]
        )
        store.intraday["THYAO"]["packed"] = zlib.compress(json.dumps(rows).encode())
        response = sample(feed, rule, end + 900)
        assert response["ready"] and response["matched"] == bool(i), response
        assert response == sample(feed, rule, end + 901)


def test_coverage_excludes_stale_observations(store):
    feed = DelayedBistAlarms(store)
    assert sample(feed, payload(timeframe="1d"), END + 900)["ready"]
    assert feed.coverage(END + 900) == {(1, 0): [1, 1]}
    assert feed.coverage(END + 3601) == {}
    assert feed.status(END + 3601)["eligible_symbols"] == 0


@pytest.mark.parametrize("mode", ["on_enter", "once_per_bar"])
@pytest.mark.parametrize("tf", ["1d", "1wk"])
@pytest.mark.parametrize(
    "gap,revision,fires",
    [(1800, False, True), (2700, False, True), (3600, False, False), (1800, True, False)],
)
def test_delayed_crossings_keep_only_fresh_same_epoch(store, mode, tf, gap, revision, fires):
    feed = DelayedBistAlarms(store)
    rule = payload(timeframe=tf, mode=mode)
    record = store.records["THYAO"]
    record["data_epoch"] = "original"
    state = None
    for end, price in [(END, 99), (END + gap, 101)]:
        if price == 101 and revision:
            record["data_epoch"] = "revised"
        observe(store, end, price)
        snap = sample(feed, rule, end + 900)
        state, event = AdvancedAlarmEngine._evaluate(
            rule, snap, state, datetime.fromtimestamp(end + 900, UTC)
        )
        assert bool(event) == (price == 101 and fires)
    _, duplicate = AdvancedAlarmEngine._evaluate(
        rule, snap, state, datetime.fromtimestamp(end + 901, UTC)
    )
    assert not duplicate


def test_short_monthly_history_preserves_weighted_score_and_invalid_data_blocks(store):
    from application.services.bist_delayed_alarms import Sample
    from application.services.custom_indicators.catalog import requirements
    from application.services.custom_indicators.live import compile_live

    history = store.daily("THYAO")[-258:]
    store.daily = lambda _: history.copy()
    sample_data = Sample(store, "THYAO", store.intraday["THYAO"], END + 900)
    frames = {
        r["timeframe"]: sample_data.bars(r["timeframe"], r["bars"])
        for r in requirements("htf_rsi_score", {}, "1d")
    }
    study = compile_live("htf_rsi_score", {}, frames, "1d")
    buckets = {k: v[-1] for k, v in frames.items()}
    result = study.evaluate(price=99, as_of=END, buckets=buckets)
    assert result["ready"]
    assert any(row["reason"] == "insufficient_native_history" for row in result["rows"])
    valid = [r for r in result["rows"] if r["ready"]]
    assert result["outputs"]["score"] == sum(r["value"] * r["weight"] for r in valid) / sum(
        r["weight"] for r in valid
    )
    from dataclasses import replace

    from application.services.custom_indicators.catalog import evaluate

    primary = replace(buckets["1D"], end=END + 3600)
    reference = evaluate("htf_rsi_score", {}, (primary,), frames, as_of=END)
    assert result["outputs"]["score"] == reference[-1]["outputs"]["score"]
    buckets.pop("1M")
    assert not study.evaluate(price=99, as_of=END, buckets=buckets)["ready"]


@pytest.mark.parametrize("indicator", ["htf_rsi_score", "smi_votes", "rmi_votes", "rsi_snapshot"])
def test_daily_study_checkpoint_matches_fresh_without_restoring_edges(store, tmp_path, indicator):
    from infrastructure.providers.bist_archive import project

    archive = BistArchive(tmp_path / "cache")
    archive.intraday = store.intraday
    archive.daily = store.daily
    archive.records = {"THYAO": project(store.daily("THYAO"), END)}
    output = {"htf_rsi_score": "score", "rsi_snapshot": "dip_score"}.get(indicator, "buy_votes")
    ref = {"field": "custom", "indicator": indicator, "output": output, "inputs": {}}
    rule = payload(timeframe="1d", condition={"op": "lte", "left": ref, "right": 25})
    first = sample(DelayedBistAlarms(archive), rule, END + 900)
    assert first["ready"]
    archive.flush_studies()
    assert archive.records["THYAO"]["study_seeds"]
    archive.daily = lambda _: pytest.fail("valid cached seed must not reread OHLC")
    second = sample(DelayedBistAlarms(archive), rule, END + 900)
    assert second["value"] == pytest.approx(first["value"], abs=1e-10)
    assert second["continuity_id"] != first["continuity_id"]


def test_developing_seed_matches_direct_full_history(store, tmp_path):
    from application.services.custom_indicators.core import rsi_values
    from infrastructure.providers.bist_archive import _groups, project

    archive = BistArchive(tmp_path / "cache")
    archive.intraday = store.intraday
    rows = store.daily("THYAO")
    record = project(rows, END)
    archive.records = {"THYAO": record}
    for tf in record["rsi_seeds"]:
        cell = archive.developing(["THYAO"], [tf], END + 900)["THYAO", tf]
        bars = _groups([*rows, archive.intraday["THYAO"]["today"]], tf, include_partial=True)
        assert cell["value"] == pytest.approx(
            rsi_values([b["close"] for b in bars], 14)[-1], abs=1e-9
        )
    assert not archive.developing(["THYAO"], ["1D"], END + 3601)


def test_two_slot_gap_survives_poll_jitter_without_losing_crossing(store):
    feed = DelayedBistAlarms(store)
    rule = payload(timeframe="1d", mode="once_per_bar")
    store.records["THYAO"]["data_epoch"] = "original"
    observe(store, END, 99)
    first = sample(feed, rule, END + 900)
    state, event = AdvancedAlarmEngine._evaluate(
        rule, first, None, datetime.fromtimestamp(END + 900, UTC)
    )
    assert state["ready"] and event is None
    # Two skipped 15m slots (gap=2700s) observed with +45s realistic 60s-loop poll jitter.
    observe(store, END + 2700, 101)
    jitter_now = END + 2700 + 945
    second = sample(feed, rule, jitter_now)
    _, event = AdvancedAlarmEngine._evaluate(
        rule, second, state, datetime.fromtimestamp(jitter_now, UTC)
    )
    assert event is not None and event["value"] == 101


def test_split_morning_holds_daily_rsi_alarm_until_archive_rescales(tmp_path):
    from infrastructure.providers.bist_archive import project

    archive = BistArchive(tmp_path / "cache.sqlite3")
    dates = [
        datetime(2026, 12, 29, tzinfo=UTC).date() - timedelta(days=i) for i in range(400, 0, -1)
    ]
    rows = [candle(d.isoformat(), 200.0 + (i % 5)) for i, d in enumerate(dates) if d.weekday() < 5]
    summary = project(rows, END - 86400)
    with closing(sqlite3.connect(archive.path)) as db, db:
        db.execute("CREATE TABLE records(symbol TEXT PRIMARY KEY,summary TEXT,bars BLOB)")
        db.execute("CREATE TABLE meta(etag TEXT)")
        db.execute("INSERT INTO meta VALUES('seed')")
        db.execute(
            "INSERT INTO records VALUES(?,?,?)",
            ("THYAO", json.dumps(summary), zlib.compress(json.dumps(rows).encode())),
        )
    archive.load()
    feed = DelayedBistAlarms(archive)
    rule = payload(
        timeframe="1d",
        mode="once_per_bar",
        condition={"op": "lte", "left": {"field": "rsi", "period": 14}, "right": 15},
    )
    # Unadjusted 1:2 split morning open at 101 TL vs yesterday's 204 TL close.
    observe(archive, END, 101.0)
    held = sample(feed, rule, END + 900)
    assert not held["ready"] and held.get("hold") is True
    state, event = AdvancedAlarmEngine._evaluate(
        rule, held, {"ready": True, "matched": False}, datetime.fromtimestamp(END + 900, UTC)
    )
    assert event is None

    # Once extend_daily rescales history by 0.5, RSI returns ~50 (no false crash trigger).
    archive.extend_daily(
        {"THYAO": (rows[-1]["time"], [], 0.5, archive.records["THYAO"]["data_epoch"])},
        END + 900,
    )
    rescaled = sample(feed, rule, END + 900)
    assert rescaled["ready"] and rescaled["value"] > 35 and not rescaled["matched"]
    _, event = AdvancedAlarmEngine._evaluate(
        rule, rescaled, state, datetime.fromtimestamp(END + 900, UTC)
    )
    assert event is None
