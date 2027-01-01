"""BIST screening projections. No network, subscriptions or live alarm inputs."""

from datetime import date
from math import isfinite

import pandas as pd
from ta.trend import ema_indicator

from application.services.market_screener import Reading
from application.services.server_alarm_evaluator import _INDICATOR_FIELDS
from infrastructure.providers.bist_archive import (
    ARCHIVE,
    CALC_VERSION,
    _groups,
    unverified_corporate_action,
)
from infrastructure.providers.bist_cached_history import _close_timestamp
from signals import calculate_combo_signal, calculate_hunter_signal

_PERIODS = {"1D": "1D", "1W": "W-FRI", "1M": "ME"}


def _scores(frame, period, strategy):
    """Only publish complete, finite Python strategy scores, including genuine zeros."""
    if strategy == "combo":
        calculate, keys = (
            calculate_combo_signal,
            {"combo_buy": "BuyScore", "combo_sell": "SellScore"},
        )
    else:
        calculate, keys = (
            calculate_hunter_signal,
            {"hunter_dip": "DipScore", "hunter_top": "TopScore"},
        )
    fields = _INDICATOR_FIELDS[strategy]
    try:
        details = (calculate(frame, period) or {}).get("details", {})
        if details.get("ActiveIndicators") != f"{len(fields)}/{len(fields)}":
            return {}
        if not all(isfinite(float(details[field])) for field in fields):
            return {}
        values = {name: int(details[key].split("/", 1)[0]) for name, key in keys.items()}
    except (TypeError, ValueError, KeyError, IndexError, AttributeError, OverflowError):
        return {}
    return values if all(0 <= value <= len(fields) for value in values.values()) else {}


def project_daily(rows, completed=None):
    """Called once per archive generation, never while paging or filtering."""
    indicators = {}
    for period, label in _PERIODS.items():
        bars = completed[period] if completed is not None else _groups(rows, period)[-500:]
        if len(bars) < 20:
            continue
        frame = pd.DataFrame(
            [(r["open"], r["high"], r["low"], r["close"]) for r in bars],
            columns=["Open", "High", "Low", "Close"],
            index=pd.DatetimeIndex([r["time"] for r in bars]),
        )
        end = bars[-1].get("end", bars[-1]["time"])
        values = {
            "end": _close_timestamp(date.fromisoformat(end)),
            "ema20": float(ema_indicator(frame.Close, window=20).iloc[-1]),
        }
        if len(bars) >= 26:
            values.update(_scores(frame, label, "combo"))
            values.update(_scores(frame, label, "hunter"))
        indicators[period] = values
    return {"volume": rows[-1].get("volume"), "indicators": indicators}


def warm_legacy_summaries(archive, *, limit=None):
    """Backfill missing derived fields in bounded batches outside the feed loop."""
    from infrastructure.providers.bist_archive import project

    original = archive.records
    changes = {}
    for symbol, record in original.items():
        rebuild = record.get("calculation_version") != CALC_VERSION
        if not rebuild and "indicators" in record and "rsi_seeds" in record:
            continue
        rows = archive.daily(symbol)
        if not rows or rows[-1]["time"] != record["date"]:
            continue
        updated = record.copy()
        if rebuild:
            summary = project(rows, record["last_price"]["received_at"])
            prior_source = record.get("last_price", {}).get("source")
            if prior_source and prior_source != ARCHIVE:
                summary["last_price"]["source"] = prior_source
                for cell in summary["cells"].values():
                    cell["source"] = prior_source
            updated.update(summary)
            updated.pop("study_seeds", None)
        elif "rsi_seeds" not in record:
            summary = project(rows, record["last_price"]["received_at"])
            updated.update({k: summary[k] for k in ("data_epoch", "rsi_seeds")})
            updated["cells"] = {
                p: {
                    **cell,
                    **{
                        k: v
                        for k, v in summary["cells"].get(p, {}).items()
                        if k.startswith("warmup_")
                    },
                }
                for p, cell in record["cells"].items()
            }
        if rebuild or "indicators" not in record:
            updated.update(project_daily(rows))
        changes[symbol] = updated
        if limit and len(changes) >= limit:
            break
    archive.publish_summaries(original, changes)


def archive_readings(archive, symbols, metrics, now):
    rows = archive.current(now)
    result = {}
    for symbol in symbols:
        row = rows.get(symbol, {})
        values = {}

        def put(key, value, stamp, source, values=values):
            if value is not None and isfinite(value) and stamp <= now:
                values[key] = Reading(value=value, as_of=stamp, source=source, kind="closed")

        price = row.get("last_price")
        active = archive.active(symbol, now)
        unsafe = unverified_corporate_action(
            row, active, getattr(archive, "adjustment_warnings", ()), symbol
        )
        if active:
            value = active["today"]["close"]
            put("price", value, active["end"], "bist_delayed")
            if price and price["value"] > 0 and not unsafe:
                put("change_pct", (value / price["value"] - 1) * 100, active["end"], "bist_delayed")
        elif price:
            put("price", price["value"], price["source_time"], price["source"])
            if not unsafe:
                put("change_pct", row.get("change_pct"), price["source_time"], price["source"])
        if unsafe:
            if values:
                result[symbol] = values
            continue
        if price and row.get("volume") is not None and row["volume"] >= 0:
            # Last completed session in shares, never a fabricated 24h TRY turnover.
            put("volume_24h", row["volume"], price["source_time"], price["source"])
        for metric in metrics:
            if metric.field == "rsi":
                if cell := row.get("cells", {}).get(metric.period):
                    put(metric.key, cell["value"], cell["bar_end"], cell["source"])
            elif point := row.get("indicators", {}).get(metric.period):
                key = "ema20" if metric.field == "ema_trend" else metric.field
                put(metric.key, point.get(key), point["end"], ARCHIVE)
        if values:
            result[symbol] = values
    return result
