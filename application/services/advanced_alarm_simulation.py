"""Evaluate a draft on a bounded window of completed candles without persisting events."""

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


def simulate_alarm(hub, instrument, condition, timeframe, mode, cooldown_seconds, *, now=None):
    canonical = canonical_timeframe(timeframe)
    timeframe = next((alias for alias, native in ALIASES.items() if native == canonical), canonical)
    plan = prepare_condition(condition, timeframe)
    custom = [ref for ref in plan.fields if isinstance(ref, PreparedCustomReference)]
    ordinary = [ref for ref in plan.fields if not isinstance(ref, PreparedCustomReference)]
    configurations = {ref.configuration_id: ref for ref in custom}
    if len(configurations) > 3 or len(plan.fields) > 16:
        raise ValueError("Simülasyon en fazla 3 özel gösterge ayarı ve 16 alanla çalışır.")
    if any(
        ref["timeframe"] != timeframe or ref["field"] in {"combo", "hunter"} for ref in ordinary
    ):
        raise ValueError(
            "Simülasyon tek ana periyotta çalışır. COMBO ve HUNTER bu önizlemede kullanılamaz."
        )

    now = now if now is not None else datetime.now(UTC).timestamp()
    market, symbol = instrument["market_type"], instrument["symbol"]
    wait = {"state": "waiting", "bars": 0, "evaluated": 0, "triggers": []}
    custom_points = {}
    for identity, ref in configurations.items():
        preview = hub.custom.preview(
            ref["indicator"], dict(ref["inputs"]), symbol, market, canonical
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

    standard_points = {}
    if ordinary:
        history = hub.history(symbol, market_type=market, timeframe=timeframe, limit=500)
        rows = history["candles"]
        if not rows:
            return {**wait, "reason": history.get("reason") or "Tamamlanmış mumlar bekleniyor."}
        frame = pd.DataFrame(rows).set_index("time")
        frame.index = pd.to_datetime(frame.index, unit="s", utc=True)
        frame.columns = [column.title() for column in frame.columns]
        frame.attrs["timeframe"] = timeframe
        frame = validate_frame(frame, timeframe, market, now)
        computed = calculate_series(
            frame, timeframe, market, ordinary, now, recent_points=WINDOW + 3
        )
        standard_points = {point.time: point for point in computed.points if point.confirmed}
        if not standard_points:
            return {**wait, "reason": "Tamamlanmış mumlar bekleniyor."}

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
        "reason": None
        if evaluated
        else "Koşulu değerlendirmek için doğrulanmış alan verisi yetersiz.",
        "bars": len(stamps) - warmup,
        "evaluated": evaluated,
        "triggers": triggers,
    }
