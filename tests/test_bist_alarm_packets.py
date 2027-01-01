"""Multi-quarter publication through the real alarm worker, with isolated SQLite."""

import asyncio
import json
import math
from datetime import UTC, date, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock

import pytest

from application.services import advanced_alarm_service as service
from application.services.bist_delayed_alarms import DelayedBistAlarms, fresh, pending_cuts
from application.services.bist_share_universe import share_universe
from infrastructure.providers import bist_delayed
from infrastructure.providers.bist_archive import BistArchive
from infrastructure.repositories import advanced_alarm_repository as repo
from tests import test_advanced_alarm_market_data as fixtures
from tests.test_advanced_alarm_backend import payload

START = int(datetime(2026, 12, 29, 7, 15, tzinfo=UTC).timestamp())


class Worker:
    def __init__(self, tmp_path):
        self.archive = BistArchive(tmp_path / "source")
        self.history = []
        self.archive.daily = lambda _: self.history.copy()
        self.feed = DelayedBistAlarms(self.archive)
        self.hub = fixtures.hub.__wrapped__(tmp_path)
        self.hub._provider.bist_unavailable = lambda: True
        self.hub._delayed = self.feed
        self.now = START
        self.engine = service.AdvancedAlarmEngine(
            self.hub,
            clock=lambda: self.now,
            wall_clock=lambda: datetime.fromtimestamp(self.now, UTC),
        )

    def publish(self, *prices, offset=0, lag=900):
        first = START + offset * 900
        raw = [
            [first + (i - 1) * 900, *(p if isinstance(p, tuple) else [p] * 4)]
            for i, p in enumerate(prices)
        ]
        text = (
            bist_delayed.PREFIX + json.dumps({"THYAO.IS": {"i": raw}}, separators=(",", ":")) + ";"
        )
        self.now = first + (len(prices) - 1) * 900 + lag
        rows = bist_delayed.validated(text, {"THYAO"}, self.now)
        self.archive.install_sessions(rows, self.now, delayed=True)

    def sweep(self, limit=20):
        for _ in range(limit):
            self.engine.tick()
            assert self.engine._runtime["last_error"] is None
            if self.engine._paused_bist_remaining is None:
                return
        pytest.fail("Consumer progress stalled")

    def events(self):
        return repo.events("admin", limit=3000)["events"]


@pytest.fixture
def worker(tmp_path):
    worker = Worker(tmp_path)
    yield worker
    assert not worker.hub._provider.calls


def save(**options):
    return repo.save_rule(
        "admin", payload(**{"timeframe": "1d", "mode": "once_per_bar", **options})
    )


def test_separate_consumer_cursors_survive_publication_during_sweep(worker):
    symbols = share_universe(equities_only=True).symbols
    membership = [{"market_type": "BIST", "symbol": symbol} for symbol in symbols]
    rules = [save(name=f"Liste {i}", symbols=membership) for i in range(4)]

    def share():
        record = worker.archive.intraday["THYAO"]
        worker.archive.intraday = dict.fromkeys(symbols, record)

    worker.publish(99)
    share()
    worker.sweep()
    assert len(worker.feed.cache) == 4 * 631
    worker.publish(101, 99, offset=1)
    share()
    worker.engine.tick()
    assert worker.engine._paused_bist_remaining
    worker.publish(96, offset=3)
    share()
    worker.sweep()
    # Revisit consumers that ran just before the latest publication.
    worker.now += 31
    worker.sweep()
    rows = worker.events()
    assert len(rows) == 4 * 631
    assert {(e["rule_id"], e["symbol"]) for e in rows} == {
        (r["id"], s) for r in rules for s in symbols
    }
    assert {e["observed_at"] for e in rows} == {"2026-12-29T07:30:00Z"}
    assert {e["value"] for e in rows} == {101}
    assert {p.stamp for p in worker.feed.cache.values()} == {START + 2700}
    assert worker.feed.processed == 4 * 631 * 4
    assert worker.feed.gaps == worker.feed.overflows == 0


@pytest.mark.parametrize("combined", [False, True])
def test_four_technical_rules_match_across_packet_boundaries(worker, combined):
    for i in range(3000, 0, -1):
        day = date(2026, 12, 29) - timedelta(days=i)
        if day.weekday() < 5:
            p = 100 + math.sin(i / 10)
            worker.history.append(
                {
                    "time": day.isoformat(),
                    "open": p,
                    "high": p + 1,
                    "low": p - 1,
                    "close": p,
                    "volume": None,
                }
            )
    worker.archive.records["THYAO"] = {"date": "2026-12-28", "data_epoch": "history"}
    for indicator in ("htf_rsi_score", "smi_votes"):
        ref = {"field": "custom", "indicator": indicator, "output": "any_signal", "inputs": {}}
        save(name=indicator, category="technical", condition={"op": "eq", "left": ref, "right": 1})
    for tf, threshold in (("1d", 10), ("1wk", 25)):
        save(
            name=tf,
            category="technical",
            timeframe=tf,
            condition={"op": "lte", "left": {"field": "rsi", "period": 14}, "right": threshold},
        )
    worker.publish(101)
    worker.sweep()
    if combined:
        worker.publish(92, 101, offset=1)
    else:
        worker.publish(92, offset=1)
        worker.sweep()
        worker.publish(101, offset=2)
    worker.sweep()
    rows = worker.events()
    assert sorted(e["rule_name"] for e in rows) == ["1d", "1wk", "htf_rsi_score"]
    assert all(e["observed_at"] == "2026-12-29T07:30:00Z" for e in rows)
    assert worker.feed.processed == 12


@pytest.mark.parametrize("trigger", ["intrabar", "bar_close"])
def test_cut_hides_later_extrema_and_restores_final_state(worker, trigger):
    worker.archive.records["THYAO"] = {"date": "2026-12-28"}
    worker.history = [
        {"time": "2026-12-28", "open": 99, "high": 99, "low": 99, "close": 99, "volume": None}
    ]
    for field, op, threshold in (("high", "gt", 104), ("low", "lt", 94)):
        save(
            name=field,
            timeframe="15m" if trigger == "bar_close" else "1d",
            trigger=trigger,
            condition={"op": op, "left": {"field": field}, "right": threshold},
        )
    worker.publish(99)
    worker.sweep()
    worker.publish((99, 105, 98, 101), (101, 109, 90, 99), offset=1)
    worker.sweep()
    assert {e["rule_name"]: (e["observed_at"], e["value"]) for e in worker.events()} == {
        "high": ("2026-12-29T07:30:00Z", 105),
        "low": ("2026-12-29T07:45:00Z", 90),
    }


@pytest.mark.parametrize("failure", [repo.CapacityPressure, OSError])
def test_retry_uncommitted_edge_before_waking_delivery(worker, monkeypatch, failure):
    rule = save()
    key = (rule["id"], rule["revision"], "THYAO")
    worker.publish(99)
    worker.sweep()
    position = worker.engine._cursor
    worker.publish(101, 99, offset=1)
    wake = []
    worker.engine.set_delivery_listener(
        lambda: wake.append((worker.feed.cache[key].stamp, len(worker.events())))
    )

    def reject(changes):
        assert len(changes) == 1 and changes[0]["event"]["value"] == 101
        raise failure()

    with monkeypatch.context() as patch:
        patch.setattr(repo, "apply_batch", reject)
        worker.engine.tick()
    assert worker.engine._runtime["last_error"] and worker.engine._cursor == position
    assert worker.feed.cache[key].stamp == START and worker.feed.processed == 1
    assert not worker.events() and not wake
    worker.sweep()
    assert wake == [(START + 1800, 1)]
    assert worker.feed.processed == 3
    assert worker.engine._states[(*key, "BIST")]["matched"] is False


def test_rule_edit_racing_apply_rejects_old_cursor_and_events(worker, monkeypatch):
    rule = save()
    worker.publish(99)
    worker.sweep()
    worker.publish(101, 99, offset=1)
    apply = repo.apply_batch

    def edit(changes):
        repo.save_rule("admin", payload(timeframe="1d", revision=1), rule["id"])
        return apply(changes)

    with monkeypatch.context() as patch:
        patch.setattr(repo, "apply_batch", edit)
        worker.sweep()
    assert worker.feed.processed == 1
    worker.sweep()
    assert worker.feed.processed == 2
    assert not worker.events()


def test_lost_commit_response_retries_without_second_event(worker, monkeypatch):
    save()
    worker.publish(99)
    worker.sweep()
    worker.publish(101, 99, offset=1)
    apply = repo.apply_batch

    def commit_then_crash(changes):
        apply(changes)
        raise OSError()

    with monkeypatch.context() as patch:
        patch.setattr(repo, "apply_batch", commit_then_crash)
        worker.engine.tick()
    assert worker.engine._runtime["last_error"]
    assert worker.feed.processed == 1 and len(worker.events()) == 1
    worker.sweep()
    assert worker.feed.processed == 3
    assert [e["value"] for e in worker.events()] == [101]


def test_correction_together_with_a_new_bar_restarts_continuity(worker):
    save(mode="on_enter")
    worker.publish(99)
    worker.sweep()
    worker.publish(98, 101)
    worker.sweep()
    assert not worker.events() and worker.feed.gaps == 1
    worker.publish(99, 102, offset=2)
    worker.sweep()
    assert [e["value"] for e in worker.events()] == [102]


def test_age_boundary_and_expired_unconsumed_rows(worker):
    save(mode="on_enter")
    worker.publish(99)
    worker.sweep()
    worker.publish(101, 99, 99, 99, offset=1)
    worker.sweep()
    assert [e["value"] for e in worker.events()] == [101]
    assert worker.feed.overflows == 0
    worker.publish(99, 102, 99, 99, 99, offset=5)
    worker.sweep()
    assert worker.feed.gaps == worker.feed.overflows == 1
    # 102 is the first usable close after loss. It establishes the baseline.
    assert len(worker.events()) == 1


def test_pending_cut_keeps_its_own_receipt_and_release_after_next_publication(worker):
    worker.publish(99)
    early = START + 1200
    worker.archive._pending_received[("THYAO", START + 1800)] = early
    worker.publish(101, offset=1)
    worker.publish(99, offset=2)
    session = worker.archive.intraday["THYAO"]
    cuts, dropped = pending_cuts(session, START, worker.now)
    assert not dropped and len(cuts) == 2
    assert cuts[0]["received_complete"] == early
    assert cuts[0]["received"] == cuts[0]["eligible"] == START + 1800
    assert cuts[1]["received"] == START + 2700
    assert [row["today"]["close"] for row in cuts] == [101, 99]
    legacy = {k: v for k, v in session.items() if k != "arrivals"}
    older, dropped = pending_cuts(legacy, START, worker.now)
    assert not dropped and older[0]["received"] == legacy["received"]


def test_half_day_last_quarter_and_verified_rollover(worker):
    save()
    close = int(datetime(2026, 10, 28, 9, 30, tzinfo=UTC).timestamp())
    next_open = int(datetime(2026, 10, 30, 7, 15, tzinfo=UTC).timestamp())
    worker.archive.records["THYAO"] = {"date": "2026-10-27"}
    worker.publish(99, offset=(close - START) // 900)
    worker.sweep()
    record = worker.archive.intraday["THYAO"]
    assert fresh(record, close + 900)
    assert not fresh(dict(record, end=close + 900, received=close + 1800), close + 1800)
    worker.archive.records["THYAO"] = {"date": "2026-10-28"}
    worker.publish(101, offset=(next_open - START) // 900)
    worker.sweep()
    assert [e["value"] for e in worker.events()] == [101]


def test_telegram_lost_ack_is_visible_after_successful_retry(worker):
    save(notify_telegram=True)
    worker.publish(99)
    worker.sweep()
    worker.publish(101, offset=1)
    worker.sweep()
    now = datetime(2026, 12, 29, 7, 45)
    first = repo.claim_delivery(now)
    assert first["delivery_uncertain"] == 0
    assert repo.claim_delivery(now + timedelta(seconds=119)) is None
    retry = repo.claim_delivery(now + timedelta(seconds=121))
    assert retry["event_ref"] == first["event_ref"] == f"#{first['id']}"
    assert retry["delivery_uncertain"] == 1
    repo.finish_delivery(retry["id"], sent=True)
    (row,) = worker.events()
    assert row["delivery_status"] == "sent" and row["delivery_attempts"] == 2
    assert row["delivery_uncertain"] == 1 and "teyitsiz" in row["delivery_error"]
    assert repo.delivery_status("admin")["uncertain"] == 1
    assert repo.delivery_status("other")["uncertain"] == 0
    assert repo.claim_delivery(now + timedelta(seconds=999)) is None


@pytest.mark.parametrize("error, expected", [(TimeoutError(), 1), (service.TelegramFailure(), 0)])
def test_retry_distinguishes_unknown_ack_from_rejection(worker, monkeypatch, error, expected):
    rule = save(notify_telegram=True)
    worker.publish(99)
    worker.sweep()
    worker.publish(101, offset=1)
    worker.sweep()
    monkeypatch.setattr(service, "telegram_configured", lambda: True)
    monkeypatch.setattr(service, "_delivery_retry_until", 0)
    assert asyncio.run(service.deliver_one(AsyncMock(side_effect=error)))
    (row,) = worker.events()
    assert row["delivery_uncertain"] == expected
    assert row["delivery_status"] == "pending"
    assert repo.delivery_status("admin")["uncertain"] == expected
    repo.save_rule("admin", payload(timeframe="1d", enabled=False, revision=1), rule["id"])
    (cancelled,) = worker.events()
    assert cancelled["delivery_status"] == "cancelled"
    assert cancelled["delivery_uncertain"] == expected
    assert "durduruldu" in cancelled["delivery_error"]


def test_bist_trigger_reaches_mock_delivery_once(worker, monkeypatch):
    save(notify_telegram=True)
    worker.publish(99)
    worker.sweep()
    assert not worker.events()
    worker.publish(101, offset=1)
    worker.sweep()
    worker.sweep()
    response = MagicMock(status=200)
    response.content.read = AsyncMock(return_value=b'{"ok":true}')
    client = MagicMock()
    client.__aenter__.return_value = client
    client.post.return_value.__aenter__.return_value = response
    monkeypatch.setattr(service.aiohttp, "ClientSession", lambda **kwargs: client)
    monkeypatch.setattr(service.settings, "telegram_token", "test-token")
    monkeypatch.setattr(service.settings, "telegram_chat_id", "test-chat")
    monkeypatch.setattr(service, "_delivery_retry_until", 0)
    assert asyncio.run(service.deliver_one())
    assert not asyncio.run(service.deliver_one())
    client.post.assert_called_once()
    assert client.post.call_args.args == ("https://api.telegram.org/bottest-token/sendMessage",)
    body = client.post.call_args.kwargs["json"]
    assert body["chat_id"] == "test-chat"
    assert "THYAO" in body["text"] and "15 dk gecikmeli" in body["text"]
    (event,) = worker.events()
    assert event["delivery_status"] == "sent"
    assert event["delivery_attempts"] == 1
    assert f"#{event['id']}" in body["text"]


@pytest.mark.parametrize("uncertain", [True, False])
def test_cancel_while_delivery_in_flight_preserves_outcome_without_retry(worker, uncertain):
    rule = save(notify_telegram=True)
    worker.publish(99)
    worker.sweep()
    worker.publish(101, offset=1)
    worker.sweep()
    lease = repo.claim_delivery()
    assert lease["delivery_attempts"] == 1
    repo.save_rule("admin", payload(timeframe="1d", enabled=False, revision=1), rule["id"])
    assert repo.delivery_status("admin")["uncertain"] == 1
    assert worker.events()[0]["delivery_uncertain"] == 1
    for _ in range(2):
        repo.finish_delivery(lease["id"], uncertain=uncertain, attempt=lease["delivery_attempts"])
    (event,) = worker.events()
    assert event["delivery_status"] == "cancelled"
    assert event["delivery_attempts"] == 1 and event["delivery_uncertain"] == int(uncertain)
    assert "durduruldu" in event["delivery_error"]
    assert repo.delivery_status("admin")["uncertain"] == int(uncertain)
    assert repo.claim_delivery(datetime(2030, 1, 1)) is None


def test_late_failure_cannot_reschedule_a_newer_lease(worker):
    save(notify_telegram=True)
    worker.publish(99)
    worker.sweep()
    worker.publish(101, offset=1)
    worker.sweep()
    now = datetime(2026, 12, 29, 7, 45)
    old = repo.claim_delivery(now)
    active = repo.claim_delivery(now + timedelta(seconds=121))
    repo.finish_delivery(old["id"], uncertain=True, attempt=old["delivery_attempts"])
    (event,) = worker.events()
    assert event["delivery_status"] == "pending"
    assert event["next_attempt_at"] == active["next_attempt_at"]
    assert event["delivery_attempts"] == 2 and event["delivery_uncertain"] == 1
    repo.finish_delivery(active["id"], sent=True, attempt=active["delivery_attempts"])
    assert repo.claim_delivery(now + timedelta(days=1)) is None


@pytest.mark.parametrize(
    "body, headers, seconds",
    [
        (b"not json", {}, 60),
        (b"x" * 65537, {"Retry-After": "111"}, 111),
        (b'{"parameters":null}', {}, 60),
        (b'{"parameters":{"retry_after":120}}', {"Retry-After": "180"}, 180),
    ],
    ids=["invalid", "oversize", "missing", "longest-delay"],
)
def test_rate_limit_response_is_a_rejection_even_with_malformed_body(
    monkeypatch, body, headers, seconds
):
    response = MagicMock(status=429, headers=headers)
    response.content.read = AsyncMock(return_value=body)
    client = MagicMock()
    client.__aenter__.return_value = client
    client.post.return_value.__aenter__.return_value = response
    monkeypatch.setattr(service.aiohttp, "ClientSession", lambda **kwargs: client)
    event = {
        "id": 1,
        "rule_name": "TEST",
        "symbol": "THYAO",
        "market_type": "BIST",
        "category": "price",
        "value": 101,
        "observed_at": "2026-12-29T07:30:00Z",
    }
    with pytest.raises(service.TelegramFailure) as error:
        asyncio.run(service.send_telegram(event))
    assert not error.value.uncertain
    assert error.value.retry_after == seconds
