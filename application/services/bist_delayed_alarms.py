"""Private delayed BIST observations for the normal rule engine, without provider IO."""

import json
import math
import sqlite3
import uuid
import zlib
from collections import OrderedDict
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime

from application.services.advanced_alarm_conditions import evaluate_prepared_condition, field_key
from application.services.advanced_alarm_series import utc
from application.services.bist_alarm_replay import ClosedBistReplay
from application.services.custom_indicators.catalog import canonical_timeframe, requirements
from application.services.custom_indicators.core import Bar, pine_rsi
from application.services.custom_indicators.live import LiveEvaluator, compile_live
from application.services.custom_indicators.score import _averages
from domain.market_providers import BIST_DELAY_SECONDS
from infrastructure.providers.bist_archive import (
    PERIODS,
    _groups,
    expected_session,
    unverified_corporate_action,
)
from infrastructure.providers.bist_intraday_archive import aggregate
from infrastructure.providers.exchange_calendar import ISTANBUL, session_calendar

MAX_AGE = 3600
MAX_PAIRS = 5000
FAST = {"15": "15m", "30": "30m", "60": "1h", "120": "2h", "240": "4h"}


def fresh(record, now):
    if not record:
        return False
    end = record["end"]
    day = datetime.fromtimestamp(end, ISTANBUL)
    kind = session_calendar.day_type("BIST", day.date())
    return (
        BIST_DELAY_SECONDS <= now - end <= MAX_AGE
        and end % 900 == 0
        and kind in ("regular", "half")
        and 600 < day.hour * 60 + day.minute <= (780 if kind == "half" else 1080)
        and day.date().isoformat()
        == record["date"]
        == datetime.fromtimestamp(now, ISTANBUL).date().isoformat()
        and end + BIST_DELAY_SECONDS <= record["received"] <= now
    )


def unknown(reason):
    return {"ready": False, "matched": None, "source": "bist_delayed", "reason": reason}


@dataclass
class Pair:
    generation: str = field(default_factory=lambda: uuid.uuid4().hex)
    token: tuple = ()
    stamp: float = 0
    result: dict = field(default_factory=dict)
    values: dict = field(default_factory=dict)
    studies: dict = field(default_factory=dict)
    rsi: dict = field(default_factory=dict)
    bar: float = 0
    previous_studies: dict = field(default_factory=dict)
    end: float = 0


class Sample:
    """One symbol at one published 15-minute close. Never read pending candles."""

    def __init__(self, archive, symbol, session, now):
        self.archive = archive
        self.symbol = symbol
        self.session = session
        self.today = session["today"]
        self.now = now
        self.frames = {}
        self.daily = None
        self.fast = None

    def rows(self, tf):
        if tf in self.frames:
            return self.frames[tf]
        if tf in PERIODS.values():
            if self.daily is None:
                expected = expected_session(self.session["end"])
                if self.archive.records.get(self.symbol, {}).get("date") != expected:
                    raise ValueError("Önceki seans kapanışı bekleniyor.")
                self.daily = self.archive.daily(self.symbol)
                if not self.daily or self.daily[-1]["time"] != expected:
                    raise ValueError("Önceki seans kapanışı bekleniyor.")
                self.daily.append(self.today)
            rows = _groups(self.daily, tf, include_partial=True)
        elif tf in FAST:
            if self.fast is None:
                self.fast = json.loads(zlib.decompress(self.session["packed"]))
            rows = aggregate(self.fast, FAST[tf], observations_only=True)
            if (
                not rows
                or datetime.fromisoformat(self.fast[-1][0]).timestamp() + 900 != self.session["end"]
            ):
                raise ValueError("Gün içi geçmiş bekleniyor.")
            if any(r.get("incomplete") for r in rows[-35:-1]):
                raise ValueError("Eksik gün içi mum.")
        else:
            raise ValueError("BIST kaynağında bu periyot yok.")
        self.frames[tf] = rows
        return rows

    def bars(self, tf, count):
        rows = self.rows(tf)[-count:]
        return tuple(
            Bar(
                datetime.fromisoformat(r["time"]).replace(tzinfo=UTC).timestamp(),
                None,
                r["open"],
                r["high"],
                r["low"],
                r["close"],
                i < len(rows) - 1,
            )
            for i, r in enumerate(rows)
        )

    def standard(self, ref, cache):
        tf = canonical_timeframe(ref["timeframe"])
        kind = ref["field"]
        price = self.today["close"]
        if kind in {"price", "close"}:
            return price
        if kind == "volume":
            return None
        if kind == "rsi" and tf not in FAST:
            n = ref["period"]
            record = self.archive.records.get(self.symbol, {})
            seed = record.get("rsi_seeds", {}).get(tf)
            if n == 14 and seed and record["date"] == expected_session(self.session["end"]):
                from application.services.rsi_tracker import WilderRsi

                return WilderRsi(*seed[:4]).value(price)
            key = tf, n
            if key not in cache:
                bars = self.bars(tf, max(515, n + 500))[:-1]
                if len(bars) <= n:
                    return None
                gain, loss = _averages(bars, n, initial_zero=False)
                cache[key] = (bars[-1].close, gain[-1], loss[-1])
            last, up, down = cache[key]
            return pine_rsi(
                (up * (n - 1) + max(0, price - last)) / n,
                (down * (n - 1) + max(0, last - price)) / n,
            )
        rows = self.rows(tf)
        if kind in {"open", "high", "low"}:
            return rows[-1][kind]
        # Use the same indicator path as closed replay, including its volume guards.
        replay = ClosedBistReplay(self.archive, self.symbol, self.now)
        replay.frames[tf] = [
            (b.time, self.session["end"], r)
            for b, r in zip(self.bars(tf, 500), rows[-500:], strict=True)
        ]
        points = replay.standard(tf, ref["timeframe"], [ref], 1)
        return (
            next(iter(points.values())).values.get(field_key(ref, ref["timeframe"]))
            if points
            else None
        )

    def custom(self, ref, pair):
        studies = pair.studies
        key = ref.configuration_id
        if key not in studies:
            indicator = ref["indicator"]
            params = dict(ref["inputs"])
            primary = ref["timeframe"]
            needed = requirements(indicator, params, primary)
            old = pair.previous_studies.pop(key, None)
            record = self.archive.records.get(self.symbol, {})
            epoch = record.get("data_epoch")
            cacheable = (
                epoch
                and hasattr(self.archive, "stage_study")
                and all(r["timeframe"] in PERIODS.values() for r in needed)
                and record["date"] == expected_session(self.session["end"])
            )
            study = None
            source = self
            if cacheable:
                identity = f"v1:{key}:{epoch}:{self.session['date']}:{self.today['open']}"
                if old is None:
                    study = LiveEvaluator.restore(
                        indicator,
                        params,
                        primary,
                        identity,
                        record.get("study_seeds", {}).get(identity),
                    )
                # Seed only the opening print and prior sessions. Current ranges
                # are always supplied separately, even after a process restart.
                source = Sample(self.archive, self.symbol, self.session, self.now)
                source.today = {
                    **self.today,
                    **dict.fromkeys(("high", "low", "close"), self.today["open"]),
                }
            if study is None:
                frames = {r["timeframe"]: source.bars(r["timeframe"], r["bars"]) for r in needed}
                study = compile_live(
                    indicator, params, frames, primary, previous=old, continuity=old is not None
                )
                if cacheable and all(
                    not r.seed or r.seed.reason in (None, "insufficient_native_history")
                    for r in study.rows
                ):
                    self.archive.stage_study(
                        self.symbol, epoch, identity, study.checkpoint(identity)
                    )
            studies[key] = study
        study = studies[key]
        current = {}
        for row in study.rows:
            if row.seed and row.seed.bucket:
                b = row.seed.bucket
                current[row.timeframe] = (
                    b
                    if row.timeframe in FAST
                    else replace(
                        b,
                        high=max(b.high, self.today["high"]),
                        low=min(b.low, self.today["low"]),
                        close=self.today["close"],
                    )
                )
        result = study.evaluate(
            price=self.today["close"], as_of=self.session["end"], buckets=current
        )
        return result["outputs"].get(ref["output"]) if result["ready"] else None


def closed_values(archive, symbol, plan, canonical, now):
    replay = ClosedBistReplay(archive, symbol, now)
    rows = [row for row in replay.rows(canonical) if row[1] is not None]
    if not rows:
        return 0, 0, {}
    stamp, end, _ = rows[-1]
    values = {}
    for ref, key in zip(plan.fields, plan.keys, strict=True):
        if ref["field"] == "custom":
            points = replay.preview(ref["indicator"], dict(ref["inputs"]), canonical)["points"]
            if points and points[-1]["ready"] and points[-1]["end"] == end:
                values[key] = points[-1]["outputs"].get(ref["output"])
        else:
            tf = canonical_timeframe(ref["timeframe"])
            replay.frames[tf] = [r for r in replay.rows(tf) if r[1] and r[1] <= end]
            points = replay.standard(tf, ref["timeframe"], [ref], 1)
            if points:
                values.update(next(iter(points.values())).values)
    return stamp, end, values


class DelayedBistAlarms:
    def __init__(self, archive):
        self.archive = archive
        self.cache = OrderedDict()
        self._stats = {}
        self._stats_until = 0
        self._coverage = {}

    def coverage(self, now):
        self.status(now)
        return self._coverage

    def status(self, now):
        if now >= self._stats_until:
            sessions = self.archive.intraday
            ends = [r["end"] for r in sessions.values() if fresh(r, now)]
            counts = {}
            for (rid, rev, symbol), pair in list(self.cache.items()):
                rec = sessions.get(symbol)
                if not pair.stamp or not rec or rec["end"] != pair.stamp or not fresh(rec, now):
                    continue
                row = counts.setdefault((rid, rev), [0, 0])
                row[0] += 1
                row[1] += int(bool(pair.result.get("ready")))
            self._coverage = counts
            self._stats = {
                "source": "bist_delayed",
                "minimum_delay_seconds": BIST_DELAY_SECONDS,
                "max_age_seconds": MAX_AGE,
                "latest_end": utc(max(ends, default=None)),
                "eligible_symbols": len(ends),
                "cached_symbols": len(sessions),
            }
            self._stats_until = now + 5
        return self._stats

    def snapshot(self, rule, symbol, plan, now):
        key = (rule["id"], rule.get("revision", 0), symbol)
        session = self.archive.intraday.get(symbol)
        daily = self.archive.records.get(symbol)
        closed = rule["trigger"] == "bar_close"
        tf = canonical_timeframe(rule["timeframe"])
        if not closed and not fresh(session, now):
            return dict(
                unknown("Gecikmeli BIST mumu bekleniyor. Son veri eski veya seans kapalı."),
                hold=True,
            )
        uses_daily = tf not in FAST or any(
            canonical_timeframe(ref["timeframe"]) not in FAST for ref in plan.fields
        )
        if uses_daily and unverified_corporate_action(
            daily,
            session if not closed else None,
            getattr(self.archive, "adjustment_warnings", ()),
            symbol,
        ):
            return dict(
                unknown("Fiyat ölçeği veya sermaye artırımı doğrulaması bekleniyor."),
                hold=True,
            )
        if closed and tf in FAST and not fresh(session, now):
            return dict(unknown("Gün içi kapanış bekleniyor."), hold=True)
        if closed and tf not in FAST and (not daily or daily["date"] != expected_session(now)):
            return dict(unknown("Güncel BIST kapanışı bekleniyor."), hold=True)
        stamp = session["end"] if session and (not closed or tf in FAST) else 0
        token = (
            stamp,
            daily["date"] if daily else None,
            daily.get("data_epoch", id(daily)) if daily else None,
            daily.get("adjustment_factor", 1) if daily else 1,
            session["received"] if stamp else None,
        )
        pair = self.cache.get(key)
        if pair and pair.token == token:
            return pair.result
        if pair and stamp and stamp < pair.stamp:
            self.cache.pop(key, None)
            return unknown("Sırasız gözlem.")
        if pair and (
            pair.token[3] != token[3]
            or (closed and token[1] == pair.token[1] and token[2] != pair.token[2])
        ):
            pair = None
        rollover = False
        if pair and stamp and stamp > pair.stamp and pair.stamp:
            prior = datetime.fromtimestamp(pair.stamp, ISTANBUL)
            current = datetime.fromtimestamp(stamp, ISTANBUL)
            final_hour = 13 if session_calendar.day_type("BIST", prior.date()) == "half" else 18
            rollover = (
                prior.hour == final_hour
                and prior.minute == 0
                and current.hour == 10
                and current.minute == 15
                and prior.date().isoformat() == expected_session(stamp) == token[1]
                and pair.token[3] == token[3]
            )
        # A sparse daily series can still witness an edge between two actual
        # observations. Never interpolate intermediate prices or fast bars.
        continuous = (
            pair
            and pair.end
            and stamp > pair.stamp
            and token[1:4] == pair.token[1:4]
            and stamp - pair.end < MAX_AGE
            and datetime.fromtimestamp(pair.end, ISTANBUL).date().isoformat() == session["date"]
            and (tf not in FAST or stamp - pair.stamp == 900)
        )
        if not pair or (not closed and not rollover and not continuous):
            pair = Pair()
        elif not closed and (rollover or tf.isdigit()):
            pair.previous_studies, pair.studies = pair.studies, {}
            if rollover:
                pair.rsi.clear()
                pair.bar = 0
        try:
            if closed:
                bar, end, values = closed_values(self.archive, symbol, plan, tf, now)
                if (
                    not end
                    or end + BIST_DELAY_SECONDS > now
                    or (tf in FAST and now - end > MAX_AGE)
                ):
                    raise ValueError("Tamamlanmış mum bekleniyor.")
                if pair.result and pair.bar == bar:
                    pair.token = token
                    pair.stamp = stamp
                    return pair.result
                if pair.end and (end <= pair.end or now - end > MAX_AGE):
                    pair = Pair()
            else:
                sample = Sample(self.archive, symbol, session, now)
                price = session["today"]["close"]
                if not math.isfinite(price) or price <= 0:
                    return unknown("Fiyat geçersiz.")
                end = stamp
                if tf.isdigit():
                    minutes = max(int(tf), 15)
                    start = (
                        datetime.fromtimestamp(end - 1, ISTANBUL)
                        .replace(hour=10, minute=0, second=0, microsecond=0)
                        .timestamp()
                    )
                    bar = start + ((end - start - 1) // (minutes * 60)) * minutes * 60
                elif tf == "1D":
                    bar = datetime.fromisoformat(session["date"]).replace(tzinfo=UTC).timestamp()
                else:
                    bar = pair.bar or sample.bars(tf, 1)[0].time
                values = {}
                for ref, k in zip(plan.fields, plan.keys, strict=True):
                    values[k] = (
                        sample.custom(ref, pair)
                        if ref["field"] == "custom"
                        else sample.standard(ref, pair.rsi)
                    )

            def resolve(ref):
                k = field_key(ref, rule["timeframe"])
                # A first complete sample establishes a neutral crossing baseline.
                # A real crossing is possible from the very next observation.
                return values.get(k), (pair.values if pair.end else values).get(k)

            result = evaluate_prepared_condition(plan, resolve)
            result.update(
                source="bist_delayed",
                observed_at=utc(end),
                source_timestamp=utc(end),
                bar_time=utc(bar),
                observation_id=f"delayed:{end}",
                continuity_id=pair.generation,
            )
            pair.values = values
            pair.bar = bar
            pair.end = end
        except (
            ValueError,
            KeyError,
            TypeError,
            IndexError,
            ArithmeticError,
            zlib.error,
            sqlite3.Error,
            OSError,
        ):
            result = unknown(
                "Gecikmeli hesap için kesintisiz geçmiş veya desteklenen periyot bekleniyor."
            )
            pair = Pair()
        pair.stamp = stamp
        pair.token = token
        pair.result = result
        self.cache[key] = pair
        self.cache.move_to_end(key)
        while len(self.cache) > MAX_PAIRS:
            self.cache.popitem(last=False)
        return result
