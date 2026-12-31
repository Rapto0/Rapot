"""Scheduled cash sessions. BIST after 2027 uses statutory holiday projections."""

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


@lru_cache(maxsize=512)
def bist_regular_end(day: date) -> datetime:
    """Exclusive boundary for continuous trading. Auctions are a separate phase."""
    kind = session_calendar.day_type("BIST", day)
    if kind not in ("regular", "half"):
        raise ValueError("No confirmed cash session")
    return datetime.combine(day, time(12, 30) if kind == "half" else time(18), ISTANBUL)


def bist_close(day: date) -> datetime:
    return bist_regular_end(day) + timedelta(minutes=10)


def bist_daily_guard(day: date) -> datetime:
    """Conservative publisher floor, separate from the actual auction close."""
    end = bist_regular_end(day)
    return end + timedelta(minutes=30 if end.hour == 12 else 15)


def bist_fresh(record, now: float) -> bool:
    if not record or "end" not in record:
        return False
    end = record["end"]
    local = datetime.fromtimestamp(end, ISTANBUL)
    return (
        900 <= now - end <= 3600
        and bist_slot(local - timedelta(minutes=15))
        and local.date().isoformat()
        == record["date"]
        == datetime.fromtimestamp(now, ISTANBUL).date().isoformat()
        and end + 900 <= record.get("received", end + 900) <= now
    )


def bist_slot(start: datetime) -> bool:
    local = start.astimezone(ISTANBUL)
    return (
        local.hour >= 10
        and not (local.minute % 15 or local.second or local.microsecond)
        and session_calendar.day_type("BIST", local.date()) in ("regular", "half")
        and local < bist_regular_end(local.date())
    )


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
