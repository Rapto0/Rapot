"""Optional EODHD BIST history. Verify the exchange mapping before using it."""

import asyncio
import re
from datetime import date, timedelta
from time import monotonic

import aiohttp

from infrastructure.providers.bist_daily import (
    DAILY_BIST,
    MarketSourceError,
    daily_bars,
    last_day_for_history,
)


class EodhdBistHistory:
    capabilities = DAILY_BIST
    source = "eodhd"

    def __init__(self, api_key):
        self._api_key = api_key
        self._client = None
        self._lock = None
        self._exchange = None
        self._exchange_until = 0.0
        self._retry_at = 0.0

    async def close(self):
        if self._client:
            await self._client.close()
        self._client = self._lock = None

    async def _request(self, path, params):
        # EODHD requires its token in the query. Prevent redirects and keep URLs
        # and request exceptions out of the application logs and responses.
        if monotonic() < self._retry_at:
            raise MarketSourceError("BIST veri sağlayıcısı istek kotası bekliyor.")
        if self._client is None:
            self._client = aiohttp.ClientSession(
                base_url="https://eodhd.com/",
                timeout=aiohttp.ClientTimeout(total=8),
                cookie_jar=aiohttp.DummyCookieJar(),
            )
        async with self._client.get(
            path,
            params={**params, "api_token": self._api_key.get_secret_value(), "fmt": "json"},
            allow_redirects=False,
        ) as response:
            if response.status == 429:
                self._retry_at = monotonic() + 60
            if response.status != 200:
                raise MarketSourceError("BIST günlük kapanış verisi alınamadı.")
            return await response.json()

    async def candles(self, symbol, timeframe, limit, before=None):
        if timeframe != "1d":
            raise ValueError("Bu BIST kaynağı günlük kapanış mumu sunar.")
        if not re.fullmatch(r"[A-Z0-9]{1,20}", symbol):
            raise ValueError("Geçersiz BIST sembolü.")
        if self._lock is None:
            self._lock = asyncio.Lock()
        last_day = last_day_for_history(before)
        if last_day < date(1990, 1, 1):
            return []
        start = last_day - timedelta(days=limit * 3 + 30)
        async with self._lock:
            try:
                if monotonic() >= self._exchange_until:
                    listings = await self._request("/api/exchanges-list/", {})
                    candidates = [
                        item["Code"]
                        for item in listings
                        if item.get("OperatingMIC") == "XIST"
                        and item.get("Currency") == "TRY"
                        and re.fullmatch(r"[A-Z0-9]{1,12}", item.get("Code", ""))
                    ]
                    if len(candidates) != 1:
                        raise MarketSourceError(
                            "BIST veri sağlayıcısında XIST ve TRY kapsamı doğrulanamadı."
                        )
                    self._exchange = candidates[0]
                    self._exchange_until = monotonic() + 3600
                rows = await self._request(
                    f"/api/eod/{symbol}.{self._exchange}",
                    {"period": "d", "from": start.isoformat(), "to": last_day.isoformat()},
                )
                if not isinstance(rows, list):
                    raise ValueError
                return daily_bars(rows, "date", last_day, limit)
            except (
                aiohttp.ClientError,
                TimeoutError,
                KeyError,
                ValueError,
                TypeError,
                AttributeError,
            ):
                raise MarketSourceError("BIST günlük kapanış verisi alınamadı.") from None
