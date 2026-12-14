"""Verified official release dates accessible inside an administrator session."""

from dataclasses import replace
from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request

from api.auth import User, get_current_admin_user
from api.rate_limit import limiter
from domain.market_calendar import EconomicCalendarPort, EconomicEvent
from infrastructure.providers.exchange_calendar import ISTANBUL
from infrastructure.providers.market_registry import market_providers
from infrastructure.providers.official_calendar import OfficialCalendar

router = APIRouter(tags=["Calendar"])
calendar_provider: EconomicCalendarPort = OfficialCalendar()


def _istanbul_release(event: EconomicEvent) -> EconomicEvent:
    if event.scheduled_at is None:
        return event
    scheduled_at = event.scheduled_at.astimezone(ISTANBUL)
    return replace(event, day=scheduled_at.date(), scheduled_at=scheduled_at)


@router.get("/calendar")
@router.get("/api/calendar")
@limiter.limit("30/minute")
async def get_calendar(
    request: Request,
    start: date | None = None,
    end: date | None = None,
    country: Literal["TR", "US"] | None = None,
    importance: Literal["high", "medium", "low"] | None = None,
    user: User = Depends(get_current_admin_user),
) -> dict:
    if start and end and start > end:
        raise HTTPException(422, "Başlangıç tarihi bitiş tarihinden sonra olamaz.")
    events = calendar_provider.events()
    feed_state = "unconfigured"
    if feed := market_providers.economic_feed:
        today = datetime.now(ISTANBUL).date()
        feed_state = "outside_window"
        # An offset-bearing event can cross midnight in Istanbul.
        if (end is None or end >= today - timedelta(days=1)) and (
            start is None or start <= today + timedelta(days=31)
        ):
            supplemental, feed_state = await feed.upcoming(today)
            events = (*events, *supplemental)
    ordered = sorted(
        map(_istanbul_release, events),
        key=lambda event: (event.day, event.scheduled_at is None, event.scheduled_at),
    )
    return {
        "source": "official_schedule",
        "verified_on": "2026-12-13",
        "supplemental_status": feed_state,
        "events": [
            event
            for event in ordered
            if (start is None or start <= event.day)
            and (end is None or event.day <= end)
            and (country is None or event.country == country)
            and (importance is None or event.importance == importance)
        ],
    }
