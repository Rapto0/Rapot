"""Validation shared by providers of completed BIST cash-market bars."""

import math
from datetime import UTC, date, datetime, timedelta

from domain.market_providers import BIST_DELAY_SECONDS, ProviderCapabilities
from infrastructure.providers.exchange_calendar import ISTANBUL, session_calendar

DAILY_BIST = ProviderCapabilities("eod", None, False, False, ("1d",), None)


class MarketSourceError(Exception):
    pass


def last_day_for_history(before: int | None, now: datetime | None = None) -> date:
    now = now.astimezone(ISTANBUL) if now is not None else datetime.now(ISTANBUL)
    day = now.date()
    kind = session_calendar.day_type("BIST", day)
    cutoff = 13 * 60 if kind == "half" else 18 * 60 + 15
    if kind == "unknown" or now.hour * 60 + now.minute < cutoff + BIST_DELAY_SECONDS // 60:
        day -= timedelta(days=1)
    if before is not None:
        # Chart sessions are represented by their date at UTC midnight.
        day = min(day, datetime.fromtimestamp((before - 1) / 1000, UTC).date())
    return day


def daily_bars(rows, date_field, last_day, limit):
    result = []
    for row in rows:
        day = date.fromisoformat(row[date_field])
        if day > last_day or session_calendar.day_type("BIST", day) == "closed":
            raise ValueError("Invalid BIST session date")
        values = {key: float(row[key]) for key in ("open", "high", "low", "close", "volume")}
        low, high = values["low"], values["high"]
        opening, close = values["open"], values["close"]
        if (
            not all(map(math.isfinite, values.values()))
            or values["volume"] < 0
            or not 0 < low <= min(opening, close) <= max(opening, close) <= high
        ):
            raise ValueError("Invalid BIST OHLCV")
        if result and day.isoformat() <= result[-1]["time"]:
            raise ValueError("Invalid BIST history order")
        result.append({"time": day.isoformat(), **values})
    return result[-limit:]
