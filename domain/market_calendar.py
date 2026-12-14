from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal, Protocol


@dataclass(frozen=True, slots=True)
class EconomicEvent:
    day: date
    country: str
    name: str
    agency: str
    source: str
    scheduled_at: datetime | None = None
    importance: str = "high"


class EconomicCalendarPort(Protocol):
    def events(self) -> tuple[EconomicEvent, ...]: ...


SessionDay = Literal["regular", "half", "closed", "unknown"]


class SessionCalendarPort(Protocol):
    def day_type(self, exchange: str, day: date) -> SessionDay: ...
