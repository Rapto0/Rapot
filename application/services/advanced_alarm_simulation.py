"""Evaluate a draft on a bounded window of completed candles without persisting events."""

from bisect import bisect_right
from datetime import UTC, datetime
from threading import BoundedSemaphore

import pandas as pd

from application.services.advanced_alarm_conditions import (
    PreparedCustomReference,
    evaluate_prepared_condition,
    field_key,
    prepare_condition,
)
from application.services.advanced_alarm_series import calculate_series, utc, validate_frame
from application.services.advanced_alarm_service import AdvancedAlarmEngine
from application.services.custom_indicators.catalog import ALIASES, canonical_timeframe

WINDOW = 200
SIMULATION_SLOT = BoundedSemaphore()


def simulate_alarm(
    hub, instrument, condition, timeframe, mode, cooldown_seconds, *, now=None, archive=None
):
    canonical = canonical_timeframe(timeframe)
    timeframe = next((alias for alias, native in ALIASES.items() if native == canonical), canonical)
    plan = prepare_condition(condition, timeframe)
    custom = [ref for ref in plan.fields if isinstance(ref, PreparedCustomReference)]
    ordinary = [ref for ref in plan.fields if not isinstance(ref, PreparedCustomReference)]
    configurations = {ref.configuration_id: ref for ref in custom}
    if len(configurations) > 3 or len(plan.fields) > 16:
        raise ValueError("Simülasyon en fazla 3 özel gösterge ayarı ve 16 alanla çalışır.")
    groups = {timeframe: []}
    for ref in ordinary:
        groups.setdefault(ref["timeframe"], []).append(ref)

    now = now if now is not None else datetime.now(UTC).timestamp()
    market, symbol = instrument["market_type"], instrument["symbol"]
    replay = None
    if market == "BIST" and archive is not None:
        from application.services.bist_alarm_replay import ClosedBistReplay

        replay = ClosedBistReplay(archive, symbol, now)
    wait = {"state": "waiting", "bars": 0, "evaluated": 0, "triggers": []}
    custom_points = {}
    for identity, ref in configurations.items():
        preview = (
            replay.preview(ref["indicator"], dict(ref["inputs"]), canonical)
            if replay
            else hub.custom.preview(
                ref["indicator"], dict(ref["inputs"]), symbol, market, canonical
            )
        )
        rows = preview["points"][-(WINDOW + 3) :]
        custom_points[identity] = {
            row["time"]: row
            for row in rows
            if row["confirmed"] and row.get("end") and row["end"] <= now
        }
        if not custom_points[identity]:
            return {
                **wait,
                "reason": preview.get("reason") or "Tamamlanmış gösterge mumları bekleniyor.",
            }

    def closed(period, refs):
        # Expensive strategy scores are deliberately bounded on the single CPU.
        count = 52 if any(ref["field"] in {"combo", "hunter"} for ref in refs) else WINDOW + 3
        if replay:
            return replay.standard(canonical_timeframe(period), period, refs, count)
        history = hub.history(symbol, market_type=market, timeframe=period, limit=500)
        rows = history["candles"]
        if not rows:
            return {}
        frame = pd.DataFrame(rows).set_index("time")
        frame.index = pd.to_datetime(frame.index, unit="s", utc=True)
        frame.columns = [column.title() for column in frame.columns]
        frame.attrs["timeframe"] = period
        frame = validate_frame(frame, period, market, now)
        computed = calculate_series(frame, period, market, refs, now, recent_points=count)
        return {point.time: point for point in computed.points if point.confirmed}

    standard_points = closed(timeframe, groups[timeframe]) if ordinary else {}
    if ordinary and not standard_points:
        return {**wait, "reason": "Ana periyotta tamamlanmış mumlar bekleniyor."}
    secondary = []
    for period, refs in groups.items():
        if period == timeframe:
            continue
        points = list(closed(period, refs).values())
        if not points:
            return {**wait, "reason": f"{period} için kapanmış mumlar bekleniyor."}
        secondary.append(([p.end for p in points], points, period))

    primary = standard_points if ordinary else next(iter(custom_points.values()))
    stamps = sorted(primary)[-WINDOW - 2 :]
    rule = {"mode": mode, "cooldown_seconds": cooldown_seconds}
    state = None
    previous_values = {}
    previous_end = None
    previous_segment = None
    triggers = []
    evaluated = 0
    warmup = max(0, len(stamps) - WINDOW)
    continuity = 0

    for index, stamp in enumerate(stamps):
        standard = standard_points.get(stamp)
        end = standard.end if standard else primary[stamp]["end"]
        segment = standard.segment if standard else None
        contiguous = previous_end is not None and segment == previous_segment
        if market == "Kripto":
            contiguous = contiguous and previous_end == stamp
        if not contiguous:
            continuity += 1
            previous_values = {}
        values = dict(standard.values) if standard else {}
        for ends, points, period in secondary:
            # Never look forward to the next higher-timeframe close.
            position = bisect_right(ends, end) - 1
            if position < 0:
                continue
            other = points[position]
            max_age = {"1d": 5 if replay else 1, "1wk": 10 if replay else 7, "1mo": 35}.get(period)
            if max_age is not None:
                if end - other.end >= max_age * 86400:
                    continue
            elif end - other.end >= other.end - other.time:
                continue
            values.update(other.values)
        for ref in custom:
            row = custom_points[ref.configuration_id].get(stamp)
            values[ref.cache_key] = (
                row["outputs"].get(ref["output"])
                if row and row["ready"] and row["end"] == end
                else None
            )

        def read(ref, current=values, previous=previous_values):
            key = field_key(ref, timeframe)
            return current.get(key), previous.get(key)

        outcome = evaluate_prepared_condition(plan, read)
        observation = {
            **outcome,
            "observation_id": str(stamp),
            "continuity_id": str(continuity),
            "bar_time": utc(stamp),
            "observed_at": utc(end),
        }
        state, event = AdvancedAlarmEngine._evaluate(
            rule, observation, state, datetime.fromtimestamp(end, UTC)
        )
        previous_values, previous_end, previous_segment = values, end, segment
        if index < warmup:
            continue
        evaluated += int(state["ready"])
        if event:
            triggers.append(event["bar_time"])

    return {
        "state": "ready" if evaluated else "waiting",
        **({"source": "bist_closed", "last_close": utc(previous_end)} if replay else {}),
        "reason": None
        if evaluated
        else "Koşulu değerlendirmek için doğrulanmış alan verisi yetersiz.",
        "bars": len(stamps) - warmup,
        "evaluated": evaluated,
        "triggers": triggers,
    }
