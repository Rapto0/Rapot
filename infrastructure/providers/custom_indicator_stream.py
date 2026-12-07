"""Plan bounded native indicator subscriptions without provider I/O."""

import hashlib

from infrastructure.providers.custom_indicator_leases import (
    LEASE_SLOTS_PER_CONNECTION,
    is_leased_timeframe,
    persistent_keys,
)

MAX_LIVE_SERIES = 8192
MAX_LIVE_CONNECTIONS = 4
MAX_CHARTS_PER_CONNECTION = 500
MAX_PROVIDER_SERIES = MAX_CHARTS_PER_CONNECTION * MAX_LIVE_CONNECTIONS


def _preferred_slot(member):
    market, symbol = member
    return (
        int.from_bytes(hashlib.sha256(f"{market}:{symbol}".encode()).digest()[:4])
        % MAX_LIVE_CONNECTIONS
    )


def plan_native_subscriptions(requested, previous_slots=None, *, lease_long_timeframes=True):
    """Plan whole symbols within verified per-socket capacity, without moving incumbents.

    The local 8,192 request budget is distinct from the provider's measured
    500 chart-session boundary on each of four sockets. A refused member is
    never partially subscribed or represented as admitted.
    """
    requested = set(requested)
    members = {}
    for key in requested:
        members.setdefault(key[:2], set()).add(key)
    leased = lease_long_timeframes and any(is_leased_timeframe(key[2]) for key in requested)
    limit = MAX_CHARTS_PER_CONNECTION - (LEASE_SLOTS_PER_CONNECTION if leased else 0)
    costs = {
        member: len(persistent_keys(keys)) if leased else len(keys)
        for member, keys in members.items()
    }
    previous = previous_slots or {}
    groups, slots, refused = {}, {}, set()
    used = {}
    for member in sorted(members):
        if member not in previous:
            continue
        slot = previous[member]
        if type(slot) is not int or not 0 <= slot < MAX_LIVE_CONNECTIONS:
            raise ValueError("Native bağlantı yerleşimi geçersiz.")
        keys = members[member]
        if used.get(slot, 0) + costs[member] > limit:
            refused.add(member)
            continue
        groups.setdefault(slot, set()).update(keys)
        slots[member] = slot
        used[slot] = used.get(slot, 0) + costs[member]
    for member in sorted(set(members) - set(previous)):
        keys = members[member]
        candidates = [
            slot
            for slot in range(MAX_LIVE_CONNECTIONS)
            if used.get(slot, 0) + costs[member] <= limit
        ]
        if not candidates:
            refused.add(member)
            continue
        preferred = _preferred_slot(member)
        slot = min(
            candidates,
            key=lambda value: (
                used.get(value, 0),
                (value - preferred) % MAX_LIVE_CONNECTIONS,
            ),
        )
        groups.setdefault(slot, set()).update(keys)
        slots[member] = slot
        used[slot] = used.get(slot, 0) + costs[member]
    return groups, slots, refused
