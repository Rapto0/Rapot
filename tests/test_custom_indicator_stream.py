from infrastructure.providers.custom_indicator_stream import (
    MAX_CHARTS_PER_CONNECTION,
    MAX_LIVE_CONNECTIONS,
    MAX_PROVIDER_SERIES,
    plan_native_subscriptions,
)


def test_verified_chart_capacity_plans_whole_members_across_balanced_sockets():
    timeframes = ("1D", "2D", "3D", "4D", "5D", "6D", "1W", "2W", "3W", "1M")
    requested = {("BIST", f"SYM{index:04}", tf) for index in range(805) for tf in timeframes}
    groups, slots, refused = plan_native_subscriptions(requested, lease_long_timeframes=False)
    assert len(groups) == MAX_LIVE_CONNECTIONS
    assert all(len(keys) == MAX_CHARTS_PER_CONNECTION for keys in groups.values())
    assert sum(map(len, groups.values())) == MAX_PROVIDER_SERIES == 2000
    assert len(slots) == 200 and len(refused) == 605
    assert not (set(slots) & refused)
    for member, slot in slots.items():
        assert {key[2] for key in groups[slot] if key[:2] == member} == set(timeframes)
    assert plan_native_subscriptions(
        sorted(requested, reverse=True), lease_long_timeframes=False
    ) == (groups, slots, refused)
    # An added lexically earlier symbol cannot move existing ordered streams.
    extended = requested | {("BIST", "A", "1D")}
    _, new_slots, _ = plan_native_subscriptions(extended, slots, lease_long_timeframes=False)
    assert all(new_slots[member] == slot for member, slot in slots.items())


def test_oversized_member_is_refused_atomically_and_does_not_consume_other_capacity():
    requested = {("BIST", "HUGE", str(value)) for value in range(1, 502)}
    requested.add(("BIST", "THYAO", "1D"))
    groups, slots, refused = plan_native_subscriptions(requested, lease_long_timeframes=False)
    assert refused == {("BIST", "HUGE")}
    assert set(slots) == {("BIST", "THYAO")}
    assert sum(map(len, groups.values())) == 1
