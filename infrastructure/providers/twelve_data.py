"""XIST end-of-day bars. A successful request proves access only to those bars."""

import asyncio
from time import monotonic

import httpx

from infrastructure.providers.bist_daily import (
    DAILY_BIST,
    MarketSourceError,
    daily_bars,
    last_day_for_history,
)


class TwelveDataBistHistory:
    capabilities = DAILY_BIST
    source = "twelve_data"

    def __init__(self, api_key):
        self._api_key = api_key
        self._client = None
        self._lock = None
        self._retry_at = 0.0

    async def close(self):
        if self._client:
            await self._client.aclose()
        self._client = self._lock = None

    async def candles(self, symbol, timeframe, limit, before=None):
        if timeframe != "1d":
            raise ValueError("Bu BIST kaynağı günlük kapanış mumu sunar.")
        if self._lock is None:
            self._lock = asyncio.Lock()
        params = {
            "symbol": symbol,
            "mic_code": "XIST",
            "interval": "1day",
            "outputsize": limit,
            "order": "desc",
            "format": "JSON",
            "adjust": "none",
        }
        last_date = last_day_for_history(before)
        params["end_date"] = last_date.isoformat()
        async with self._lock:
            if monotonic() < self._retry_at:
                raise MarketSourceError("BIST veri sağlayıcısı istek kotası bekliyor.")
            if self._client is None:
                self._client = httpx.AsyncClient(
                    base_url="https://api.twelvedata.com",
                    timeout=8,
                    headers={"Authorization": "apikey " + self._api_key.get_secret_value()},
                )
            try:
                response = await self._client.get("/time_series", params=params)
                payload = response.json()
                if response.status_code == 429 or payload.get("code") == 429:
                    self._retry_at = monotonic() + 60
                    raise MarketSourceError("BIST veri sağlayıcısı istek kotası doldu.")
                response.raise_for_status()
                meta = payload.get("meta", {})
                if (
                    meta.get("mic_code"),
                    meta.get("symbol"),
                    meta.get("interval"),
                    meta.get("currency"),
                ) != ("XIST", symbol, "1day", "TRY"):
                    raise MarketSourceError(
                        "BIST günlük seri kimliği veya erişim yetkisi doğrulanamadı."
                    )
                return daily_bars(reversed(payload["values"]), "datetime", last_date, limit)
            except (httpx.HTTPError, KeyError, ValueError, TypeError, AttributeError):
                raise MarketSourceError("BIST günlük kapanış verisi alınamadı.") from None
