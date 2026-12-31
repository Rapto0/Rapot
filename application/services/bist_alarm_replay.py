"""Bounded manual replay. No subscriptions, delivery, saved rules or live state."""

import json
import zlib
from dataclasses import replace
from datetime import UTC, datetime

import pandas as pd

from application.services.advanced_alarm_conditions import field_key
from application.services.advanced_alarm_series import calculate_series, validate_frame
from application.services.custom_indicators.catalog import evaluate, requirements
from application.services.custom_indicators.core import Bar, rsi_values
from infrastructure.providers.bist_archive import PERIODS, _day, _groups
from infrastructure.providers.bist_cached_history import _close_timestamp
from infrastructure.providers.bist_intraday_archive import aggregate


class ClosedBistReplay:
    def __init__(self, archive, symbol, now):
        if hasattr(archive, "permits") and not archive.permits("scan"):
            raise ValueError("BIST gösterim ve hesap izni bekleniyor.")
        self.daily = [
            row for row in archive.daily(symbol) if _close_timestamp(_day(row["time"])) + 900 <= now
        ]
        record = archive.intraday.get(symbol)
        self.fast = json.loads(zlib.decompress(record["packed"])) if record else []
        self.now = now
        self.received = (
            archive.records.get(symbol, {}).get("last_price", {}).get("received_at")
            if hasattr(archive, "records")
            else None
        )
        self.session_received = record.get("received") if record else None
        self.frames = {}

    def rows(self, tf):
        if tf in self.frames:
            return self.frames[tf]
        rows = []
        if tf in PERIODS.values():
            for row in _groups(self.daily, tf, include_partial=True):
                stamp = datetime.fromisoformat(row["time"]).replace(tzinfo=UTC).timestamp()
                end = (
                    None
                    if row.get("forming")
                    else _close_timestamp(_day(row.get("end", row["time"])))
                )
                rows.append((stamp, end, row))
        elif tf in {"15", "30", "60", "120", "240"}:
            period = {"15": "15m", "30": "30m", "60": "1h", "120": "2h", "240": "4h"}[tf]
            for row in aggregate(self.fast, period):
                start = datetime.fromisoformat(row["time"]).timestamp()
                end = start + int(tf) * 60
                if end + 900 <= self.now:
                    rows.append((start, end, row))
        self.frames[tf] = rows
        return rows

    def preview(self, indicator, inputs, tf):
        frames = {}
        for need in requirements(indicator, inputs, tf):
            unit = need["timeframe"]
            bars = self.rows(unit)[-need["bars"] :]
            if not bars:
                return {"points": [], "reason": f"{unit} için kapanmış BIST mumu yok."}
            frames[unit] = tuple(
                Bar(t, e, r["open"], r["high"], r["low"], r["close"], e is not None)
                for t, e, r in bars
            )
        primary = tuple(b for b in frames[tf] if b.confirmed)
        values = evaluate(indicator, inputs, primary, frames, tf, as_of=self.now)
        return {
            "points": [
                dict(value, time=b.time, end=b.end, confirmed=True)
                for b, value in zip(primary, values, strict=True)
            ]
        }

    def chart(self, indicator, inputs, tf):
        result = self.preview(indicator, inputs, tf)
        points = result["points"][-200:]
        last = points[-1] if points else None
        return {
            "source": "BIST · kapanmış mumlar",
            "state": "ready" if last and last["ready"] else "waiting",
            "reason": result.get("reason") or (last.get("reason") if last else "Geçmiş yetersiz."),
            "source_timestamp": last["end"] if last else None,
            "received_at": self.session_received if tf.isnumeric() else self.received,
            "requirements": requirements(indicator, inputs, tf),
            "limits": {"bars": 200},
            "points": points,
            "latest": last,
        }

    def standard(self, canonical, timeframe, refs, limit):
        rows = [(t, e, r) for t, e, r in self.rows(canonical) if e is not None]
        if not rows:
            return {}
        # Reuse the validated series path. Missing volume never satisfies a condition.
        frame = pd.DataFrame(
            [
                [r["open"], r["high"], r["low"], r["close"], r["volume"] or 0]
                for _, _, r in rows[-500:]
            ],
            columns=["Open", "High", "Low", "Close", "Volume"],
            index=pd.to_datetime([t for t, _, _ in rows[-500:]], unit="s", utc=True),
        )
        frame.attrs.update(
            timeframe=timeframe,
            volume_verified=all(r["volume"] is not None for _, _, r in rows[-500:]),
        )
        frame = validate_frame(frame, timeframe, "BIST", self.now)
        series = calculate_series(frame, timeframe, "BIST", refs, self.now, recent_points=limit)
        ends = {t: e for t, e, _ in rows}
        # Match the tracker's Wilder seed, including the full available daily history.
        oscillators = {
            field_key(ref, timeframe): rsi_values(
                (r["close"] for _, _, r in rows), ref.get("period", 14)
            )[-len(series.points) :]
            for ref in refs
            if ref["field"] == "rsi"
        }
        return {
            p.time: replace(
                p,
                end=ends[p.time],
                confirmed=True,
                values={**p.values, **{k: v[i] for k, v in oscillators.items()}},
            )
            for i, p in enumerate(series.points)
        }
