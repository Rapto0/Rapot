"""Supplement the official calendar when the account can read Finnhub events."""

import asyncio
from datetime import date, datetime, timedelta
from time import monotonic

import httpx

from domain.market_calendar import EconomicEvent

_SOURCE = "https://finnhub.io/docs/api/economic-calendar"


class FinnhubCalendar:
    def __init__(self, api_key):
        self._api_key = api_key
        self._client = None
        self._lock = None
        self._refresh_at = 0.0
        self._events = ()
        self._status = "pending"

    async def close(self):
        if self._client:
            await self._client.aclose()
        self._client = self._lock = None

    async def upcoming(self, today: date):
        if self._lock is None:
            self._lock = asyncio.Lock()
        async with self._lock:
            if monotonic() < self._refresh_at:
                return self._events, self._status
            if self._client is None:
                self._client = httpx.AsyncClient(
                    base_url="https://finnhub.io/api/v1/",
                    headers={"X-Finnhub-Token": self._api_key.get_secret_value()},
                    timeout=3,
                )
            end = today + timedelta(days=30)
            try:
                response = await self._client.get(
                    "calendar/economic", params={"from": today.isoformat(), "to": end.isoformat()}
                )
                response.raise_for_status()
                self._events = parse_events(response.json()["economicCalendar"], today, end)
                self._status = "available"
            except (httpx.HTTPError, KeyError, ValueError, TypeError):
                self._events = ()
                self._status = "unavailable"
            self._refresh_at = monotonic() + 1800
            return self._events, self._status


def parse_events(rows, start, end):
    if not isinstance(rows, list) or len(rows) > 5000:
        raise ValueError("Invalid calendar event list")
    events = {}
    for row in rows:
        if not isinstance(row, dict) or row.get("country") not in {"TR", "US"}:
            continue
        country, name, impact = row["country"], row.get("event"), row.get("impact")
        if not isinstance(name, str) or not 0 < len(name.strip()) <= 180:
            continue
        if impact not in ("low", "medium", "high"):
            continue
        try:
            stamp = datetime.fromisoformat(row.get("time", ""))
        except (ValueError, TypeError):
            continue
        if start <= stamp.date() <= end:
            # The contract supplies timestamps without a timezone. Only an
            # explicit offset permits a countdown.
            when = stamp if stamp.tzinfo else None
            events.setdefault(
                (stamp.date(), country, name),
                EconomicEvent(stamp.date(), country, name, "Finnhub", _SOURCE, when, impact),
            )
    return tuple(events.values())
