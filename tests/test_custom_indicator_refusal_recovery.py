"""Provider refusals remain explicit but temporary errors cannot poison a session forever."""

from infrastructure.providers.custom_indicator_leases import LEASE_RETRY_MAX_SECONDS
from tests.test_custom_indicator_leases import DAY, LONG, MEMBER, ROWS, event, setup_book


def test_unknown_long_rejection_has_deadline_and_new_lease_not_permanent_refusal():
    book, clock = setup_book()
    book.confirm(event(book, DAY))
    rejected = event(book, LONG)
    assert book.reject({**rejected, "reason": "provider_series_error"})
    assert book.status()["lease_direct_refused"] == 1
    assert book.status()["lease_retry_waiting"] == 1
    assert not book.ready(MEMBER, {DAY, LONG})
    assert LONG not in book.desired()[1]
    assert not book.scheduling_due
    clock[0] += 29
    assert not book.scheduling_due
    clock[0] += 1
    assert book.scheduling_due
    retry = event(book, LONG)
    assert retry["native_lease_id"] != rejected["native_lease_id"]
    assert not book.reject(rejected)
    assert not book.confirm(rejected)["accepted"]
    assert book.confirm(retry)["accepted"]
    assert book.ready(MEMBER, {DAY, LONG})
    assert book.status()["lease_refused"] == 0
    assert book.status()["rejection_reasons"] == {}


def test_permission_rejection_backoff_is_capped_and_does_not_spin():
    book, clock = setup_book()
    book.confirm(event(book, DAY))
    delays = []
    for _ in range(10):
        rejected = event(book, LONG)
        assert book.reject({**rejected, "reason": "permission_denied"})
        due = book._retry[LONG][1]
        delays.append(due - clock[0])
        for _ in range(3):
            assert LONG not in book.desired()[1]
            assert not book.scheduling_due
        clock[0] = due
    assert delays[:3] == [30, 60, 120]
    assert max(delays) == LEASE_RETRY_MAX_SECONDS


def test_invalid_symbol_stays_explicit_without_daily_retry_storm():
    book, clock = setup_book()
    book.confirm(event(book, DAY))
    rejected = event(book, LONG)
    assert book.reject({**rejected, "reason": "unknown_symbol"})
    clock[0] += 100_000
    book.confirm(event(book, DAY, (ROWS[-1], (1_799_345_600, 120, 150, 100, 140))))
    assert LONG not in book.desired()[1]
    assert not book.scheduling_due
    assert book.status()["lease_direct_refused"] == 1
    assert book.status()["lease_retry_waiting"] == 0


def test_refused_period_does_not_block_unrelated_valid_period():
    other = (*MEMBER, "1W")
    book, _ = setup_book({DAY, LONG, other})
    book.confirm(event(book, DAY))
    rejected, good = event(book, LONG), event(book, other)
    assert book.reject({**rejected, "reason": "provider_series_error"})
    assert book.confirm(good)["accepted"]
    assert book.ready(MEMBER, {DAY, other})
    assert not book.ready(MEMBER, {DAY, LONG})


def test_persistent_transient_rejection_reopens_at_deadline_with_new_context():
    book, clock = setup_book({LONG})  # The implicit daily anchor also retains retry state.
    old = event(book, DAY)
    assert book.reject({**old, "reason": "temporary_unavailable"})
    book.configure({LONG}, {MEMBER: 0})
    assert DAY in book._retry
    book.desired()
    assert not book.scheduling_due
    assert book.status()["lease_retry_waiting"] == 1
    clock[0] += 29
    assert not book.scheduling_due
    clock[0] += 1
    assert book.scheduling_due
    fresh = event(book, DAY)
    assert fresh["native_request_generation"] != old["native_request_generation"]
    assert not book.confirm(old)["accepted"]
    assert not book.reject({**old, "reason": "temporary_unavailable"})
    assert book.confirm(fresh)["accepted"]
    assert book.confirm(event(book, LONG))["accepted"]
    assert book.ready(MEMBER, {DAY, LONG})
    assert not book.status()["rejection_reasons"]


def test_unknown_anchor_does_not_retry_after_time_or_new_auth():
    book, clock = setup_book()
    old = event(book, DAY)
    assert book.reject({**old, "reason": "unknown_symbol"})
    book.auth_refreshed()
    clock[0] += 100_000
    assert event(book, DAY)["native_request_generation"] == old["native_request_generation"]
    assert not book.scheduling_due
    assert not book.ready(MEMBER, {DAY, LONG})
