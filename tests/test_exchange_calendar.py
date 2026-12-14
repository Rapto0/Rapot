from datetime import date, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pandas as pd
import pytest
from pydantic import SecretStr

from api.routes import calendar_routes
from application.services.server_alarm_evaluator import _expected_latest_open
from domain.market_calendar import EconomicEvent
from infrastructure.providers.exchange_calendar import bist_cache_ttl, session_calendar
from infrastructure.providers.finnhub_calendar import FinnhubCalendar
from infrastructure.providers.official_calendar import OfficialCalendar


@pytest.mark.parametrize(
    "day,expected",
    [
        ("2026-03-19", "half"),
        ("2027-03-10", "closed"),
        ("2028-05-04", "half"),
        ("2029-04-23", "closed"),
        ("2030-04-15", "closed"),
        ("2031-08-04", "unknown"),
    ],
)
def test_exchange_session_days(day, expected):
    assert session_calendar.day_type("BIST", date.fromisoformat(day)) == expected


@pytest.mark.parametrize(
    "instant,seconds",
    [
        ("2026-12-11T18:14:59+03:00", 300),
        ("2026-12-11T18:15:00+03:00", 43200),
        ("2027-03-10T12:00:00+03:00", 43200),
        ("2027-03-08T13:02:00+03:00", 43200),
        ("2026-12-14T09:54:01+03:00", 59),
        ("2026-12-14T09:55:00+03:00", 300),
    ],
)
def test_daily_cache_never_carries_an_old_close_past_reopening(instant, seconds):
    assert bist_cache_ttl(datetime.fromisoformat(instant), 300) == seconds


def test_previous_daily_bar_after_bayram_is_the_half_session():
    now = pd.Timestamp("2027-03-12T10:00:00+03:00")
    assert _expected_latest_open(now, "BIST", "1d") == pd.Timestamp("2027-03-08T00:00:00+03:00")


def test_official_release_dates_preserve_dst_and_unknown_time():
    events = {
        event.day: event for event in OfficialCalendar().events() if event.agency in {"BLS", "TÜİK"}
    }
    assert events[date(2027, 1, 4)].scheduled_at is None
    assert events[date(2027, 1, 13)].scheduled_at.isoformat() == "2027-01-13T08:30:00-05:00"
    assert events[date(2027, 4, 13)].scheduled_at.isoformat() == "2027-04-13T08:30:00-04:00"


def test_calendar_filters_and_sorts_using_istanbul_day(authenticated_api_client, monkeypatch):
    today = datetime.now(calendar_routes.ISTANBUL).date()
    src = "https://example.test"
    late_us = datetime.fromisoformat(f"{today.isoformat()}T20:30:00-05:00")
    next_day = today + timedelta(days=1)
    official = [
        EconomicEvent(next_day, "US", "Known later", "BLS", src, late_us + timedelta(hours=4)),
        EconomicEvent(next_day, "US", "Day only", "Fed", src),
    ]
    extra = EconomicEvent(today, "US", "Crosses midnight", "Finnhub", src, late_us, "medium")
    mock = AsyncMock(return_value=((extra,), "available"))
    monkeypatch.setattr(calendar_routes.calendar_provider, "events", lambda: tuple(official))
    monkeypatch.setattr(
        calendar_routes.market_providers, "economic_feed", SimpleNamespace(upcoming=mock)
    )

    response = authenticated_api_client.get(
        "/calendar", params={"start": str(next_day), "end": str(next_day), "country": "US"}
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["supplemental_status"] == "available"
    assert [event["name"] for event in payload["events"]] == [
        "Crosses midnight",
        "Known later",
        "Day only",
    ]
    assert payload["events"][0]["scheduled_at"] == f"{next_day.isoformat()}T04:30:00+03:00"
    assert payload["events"][2]["scheduled_at"] is None
    mock.assert_awaited_once_with(today)
    outside = authenticated_api_client.get("/calendar", params={"start": "2099-01-01"}).json()
    assert outside["supplemental_status"] == "outside_window"
    assert not outside["events"]
    mock.assert_awaited_once()


@pytest.mark.asyncio
@pytest.mark.parametrize("response_status", [200, 403])
async def test_optional_calendar_respects_access_and_source_time(response_status):
    feed = FinnhubCalendar(SecretStr("fixture"))
    day = date(2027, 1, 1)
    calls = []

    def response(request):
        calls.append(request.url.path)
        assert request.url.params["to"] == "2027-01-31"
        return httpx.Response(
            response_status,
            json={
                "economicCalendar": [
                    {
                        "country": "US",
                        "event": "Release",
                        "impact": "high",
                        "time": "2027-01-08 13:30:00",
                    },
                    {
                        "country": "GB",
                        "event": "Other",
                        "impact": "high",
                        "time": "2027-01-08 13:30:00",
                    },
                ]
            },
        )

    feed._client = httpx.AsyncClient(
        base_url="https://example.test", transport=httpx.MockTransport(response)
    )
    try:
        events, state = await feed.upcoming(day)
        assert await feed.upcoming(day) == (events, state)
        assert len(calls) == 1
        if response_status == 200:
            assert state == "available" and len(events) == 1
            assert events[0].scheduled_at is None
        else:
            assert state == "unavailable" and not events
    finally:
        await feed.close()
