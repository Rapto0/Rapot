"""Leased scanner RSI calculations over the existing native history and quote workers."""

from collections import OrderedDict
from dataclasses import dataclass, field

from application.services.custom_indicators.core import Bar, pine_rsi

NATIVE_TIMEFRAMES = {
    "15m": "15",
    "30m": "30",
    "1h": "60",
    "2h": "120",
    "4h": "240",
    **{
        f"{count}{unit}": f"{count}{unit}"
        for unit, maximum in (("D", 6), ("W", 3), ("M", 2))
        for count in range(1, maximum + 1)
    },
}
RSI_LENGTH = 14
HISTORY_BARS = 240
MAX_TRACKER_SYMBOLS = 25
MAX_TRACKER_VIEWS = 4
# Keep the computed page subscribed between the scanner's two-minute reads.
LEASE_SECONDS = 150
STALE_SECONDS = 30
HISTORY_SPACING = 2
HISTORY_REFRESH = 21600
IDLE_SEED_SECONDS = 15 * 60
MAX_IDLE_SEEDS = MAX_TRACKER_SYMBOLS * len(NATIVE_TIMEFRAMES)
DISPLAY_SYMBOLS = MAX_TRACKER_SYMBOLS * MAX_TRACKER_VIEWS
DISPLAY_SECONDS = 86400
TRACKER_GROUP_SECONDS = 120


@dataclass(frozen=True, slots=True)
class WilderRsi:
    """SMA of the first 14 changes, then Wilder's recurrence."""

    last: float
    count: int = 0
    gain: float = 0.0
    loss: float = 0.0

    def add(self, price):
        delta = price - self.last
        up, down = max(delta, 0.0), max(-delta, 0.0)
        if self.count < RSI_LENGTH:
            count = self.count + 1
            return WilderRsi(
                price,
                count,
                (self.gain * self.count + up) / count,
                (self.loss * self.count + down) / count,
            )
        return WilderRsi(
            price,
            self.count,
            self.gain + (up - self.gain) / RSI_LENGTH,
            self.loss + (down - self.loss) / RSI_LENGTH,
        )

    def value(self, price):
        current = self.add(price)
        if current.count == RSI_LENGTH:
            return pine_rsi(current.gain, current.loss)
        return None


@dataclass(frozen=True, slots=True)
class TrackerSeed:
    previous: Bar
    current: Bar
    state: WilderRsi
    epoch: int
    loaded: float
    bars: int = 0

    @classmethod
    def build(cls, bars, epoch, now):
        state = WilderRsi(bars[0].close)
        for bar in bars[1:-1]:
            state = state.add(bar.close)
        return cls(bars[-2], bars[-1], state, epoch, now, len(bars))

    def matches(self, pair):
        previous, current = pair
        return (
            self.current.time == current.time
            and self.previous.time == previous.time
            and self.previous.close == previous.close
        )

    def advance(self, closed, current):
        if self.current.time != closed.time:
            return None
        return TrackerSeed(
            closed, current, self.state.add(closed.close), self.epoch, self.loaded, self.bars + 1
        )


@dataclass(slots=True)
class TrackerDisplay:
    """Last validated observations for display only, independent of an active lease."""

    epoch: int
    cells: dict = field(default_factory=dict)
    price: dict | None = None


class RsiTrackerData:
    """Owner lock protects leases, compact seeds and one atomic row per symbol."""

    def __init__(self):
        self.views = {}
        self._wide_views = {}
        self.seeds = {}
        self._idle_seeds = OrderedDict()
        self.rows = {}
        self.display: OrderedDict[tuple[str, str], TrackerDisplay] = OrderedDict()
        self.retry = {}
        self.next_history = 0

    def demands(self, now):
        self.views = {key: value for key, value in self.views.items() if value[0] > now}
        self._wide_views = {
            key: value for key, value in self._wide_views.items() if key in self.views
        }
        demanded = {}
        for _, members, periods in self.views.values():
            for member in members:
                if member not in demanded and len(demanded) == MAX_TRACKER_SYMBOLS:
                    continue
                demanded.setdefault(member, set()).update(periods)
        return demanded

    def request(self, view, members, periods, now):
        self.demands(now)
        if not members:
            self.views.pop(view, None)
            self._wide_views.pop(view, None)
        elif view in self.views or len(self.views) < MAX_TRACKER_VIEWS:
            if len(members) > MAX_TRACKER_SYMBOLS:
                signature = (frozenset(members), frozenset(periods))
                current = self._wide_views.get(view)
                if current is None or current[0] != signature:
                    current = self._wide_views[view] = (signature, now, members)
                _, started, ordered = current
                groups = (len(ordered) + MAX_TRACKER_SYMBOLS - 1) // MAX_TRACKER_SYMBOLS
                start = int((now - started) // TRACKER_GROUP_SECONDS) % groups * MAX_TRACKER_SYMBOLS
                members = ordered[start : start + MAX_TRACKER_SYMBOLS]
            else:
                self._wide_views.pop(view, None)
            self.views[view] = (now + LEASE_SECONDS, members, periods)
        return self.demands(now)

    def prune(self, wanted, now):
        # Keep at most one page of compact seeds without keeping its subscriptions.
        for key, (expires, _) in tuple(self._idle_seeds.items()):
            if now >= expires:
                del self._idle_seeds[key]
        for key in [key for key in self.seeds if key not in wanted]:
            self._idle_seeds[key] = (now + IDLE_SEED_SECONDS, self.seeds.pop(key))
            self._idle_seeds.move_to_end(key)
        overflow = len(self._idle_seeds) - MAX_IDLE_SEEDS
        if overflow > 0:
            # A newly revisited page needs its saved seeds until the live pairs arrive.
            evictable = [key for key in self._idle_seeds if key not in wanted]
            for key in evictable[:overflow]:
                del self._idle_seeds[key]
        self.retry = {key: retry for key, retry in self.retry.items() if key in wanted}
        members = {key[:2] for key in wanted}
        self.rows = {member: row for member, row in self.rows.items() if member in members}

    def restore_seed(self, key, pair, epoch, now):
        saved = self._idle_seeds.pop(key, None)
        if saved is not None:
            expires, seed = saved
            if (
                now < expires
                and seed.epoch == epoch
                and now - seed.loaded < HISTORY_REFRESH
                and seed.matches(pair)
            ):
                self.seeds[key] = seed
                return seed
        return None

    def invalidate(self, member=None, key=None):
        if member is None:
            self.seeds.clear()
            self._idle_seeds.clear()
            self.rows.clear()
            self.retry.clear()
        else:
            self.rows.pop(member, None)
            if key is None:
                self.display.pop(member, None)
            elif (saved := self.display.get(member)) is not None:
                saved.cells.pop(key[2], None)
            for seeds in (self.seeds, self._idle_seeds):
                for series in tuple(seeds):
                    if series[:2] == member and (key is None or series == key):
                        seeds.pop(series)

    def _display_row(self, member, epoch):
        row = self.display.get(member)
        if row is None or row.epoch != epoch:
            row = self.display[member] = TrackerDisplay(epoch)
        self.display.move_to_end(member)
        if len(self.display) > DISPLAY_SYMBOLS:
            self.display.popitem(last=False)
        return row

    def display_row(self, member, epoch):
        row = self.display.get(member)
        return row if row is not None and row.epoch == epoch else None

    def _remember_candle(self, key, epoch, value, bar, kind, now, *, warmup_bars=None, seed=None):
        if value is None:
            return
        row = self._display_row(key[:2], epoch)
        prior = row.cells.get(key[2])
        if prior is None or (prior["bar_time"], prior["kind"] == "closed") <= (
            bar.time,
            kind == "closed",
        ):
            record = {
                "value": value,
                "bar_time": bar.time,
                "received_at": now,
                "kind": kind,
            }
            if kind == "closed" and bar.end is not None:
                record["bar_end"] = bar.end
            if warmup_bars:
                record["warmup_bars"] = warmup_bars
                record["warmup_short"] = warmup_bars < 100
            if seed is not None:
                record["seed"] = seed
            row.cells[key[2]] = record

    def observe(self, member, periods, witness, source, received, price, epoch, now):
        cells = {}
        for tf in periods:
            key = (*member, tf)
            seed, observed = self.seeds.get(key), witness(key)
            if seed is None or seed.epoch != epoch or observed is None:
                continue
            pair, day = observed
            current = pair[-1]
            if (
                not seed.matches(pair)
                or not day.time <= source < (day.end or day.time)
                or source < current.time
                or current.end is not None
                and source >= current.end
                or current.end is None
                and tf[-1] not in "DWM"
            ):
                continue
            value = seed.state.value(price)
            if value is not None:
                cells[tf] = {"value": value, "bar_time": current.time}
        self.rows[member] = {
            "epoch": epoch,
            "source_time": source,
            "received_at": received,
            "price": price,
            "cells": cells,
            "observed_at": now,
        }
        display = self._display_row(member, epoch)
        if display.price is None or display.price["source_time"] <= source:
            display.price = {"value": price, "source_time": source, "received_at": received}

    def advance(self, key, closed, current, now):
        self.rows.pop(key[:2], None)
        self._idle_seeds.pop(key, None)
        seed = self.seeds.get(key)
        if seed is not None:
            advanced = seed.advance(closed, current)
            if advanced is None:
                self.seeds.pop(key)
            else:
                self.seeds[key] = advanced
                seed_vec = (
                    [
                        advanced.state.last,
                        advanced.state.count,
                        advanced.state.gain,
                        advanced.state.loss,
                        current.time,
                        current.end,
                    ]
                    if current.end is not None and 0 < current.time < current.end
                    else None
                )
                self._remember_candle(
                    key,
                    seed.epoch,
                    seed.state.value(closed.close),
                    closed,
                    "closed",
                    now,
                    warmup_bars=seed.bars or None,
                    seed=seed_vec,
                )

    def install(self, key, seed):
        self._idle_seeds.pop(key, None)
        previous = self.seeds.get(key)
        if previous and previous.state != seed.state and (row := self.rows.get(key[:2])):
            row["cells"].pop(key[2], None)
        self.seeds[key] = seed
        self._remember_candle(
            key,
            seed.epoch,
            seed.state.value(seed.current.close),
            seed.current,
            "candle",
            seed.loaded,
        )
