"""Scheduled cash sessions. BIST after 2026 uses statutory holiday projections."""

import json
from datetime import date, datetime, time, timedelta
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

from domain.market_calendar import SessionCalendarPort, SessionDay

ISTANBUL = ZoneInfo("Europe/Istanbul")
_DATA_FILE = Path(__file__).resolve().parents[2] / "frontend/src/lib/exchange-days.json"


@lru_cache(maxsize=1)
def _calendar():
    return json.loads(_DATA_FILE.read_text(encoding="utf-8"))


class ExchangeCalendar:
    def day_type(self, exchange: str, day: date) -> SessionDay:
        if day.weekday() >= 5:
            return "closed"
        calendar = _calendar().get(exchange, {}).get(str(day.year))
        if calendar is None:
            return "unknown"
        key = day.isoformat()[5:]
        if key in calendar["closed"]:
            return "closed"
        return "half" if key in calendar["half"] else "regular"


session_calendar: SessionCalendarPort = ExchangeCalendar()


def bist_cache_ttl(instant: datetime, regular_ttl: int) -> int:
    now = instant.astimezone(ISTANBUL)
    day = now.date()
    kind = session_calendar.day_type("BIST", day)
    opens = time(9, 55)
    closes = time(13) if kind == "half" else time(18, 15)
    if kind == "unknown" or (kind != "closed" and opens <= now.time() < closes):
        return regular_ttl
    if kind == "closed" or now.time() >= closes:
        day += timedelta(days=1)
        while session_calendar.day_type("BIST", day) == "closed":
            day += timedelta(days=1)
    reopen = datetime.combine(day, opens, ISTANBUL)
    return max(1, min(43200, int((reopen - now).total_seconds())))
