"""Read-only Binance Spot market access shared by the terminal API."""

from __future__ import annotations

import asyncio
import math
from collections import defaultdict
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from time import monotonic

import httpx

from domain.tracker_symbols import CRYPTO_PAIR
from websocket_manager import normalize_stream_symbol, ws_manager


class BinanceUnavailable(Exception):
    """The upstream cannot currently service a market-data request."""


class BinanceSymbolUnavailable(ValueError):
    """Binance did not recognize the requested Spot symbol."""


class BinanceMarketGateway:
    def __init__(self, stream=ws_manager):
        self.stream = stream
        self._client: httpx.AsyncClient | None = None
        self._tokens = 4.0
        self._updated = monotonic()
        self._blocked_until = 0.0
        self._slow_until = 0.0
        self._failures = 0
        self._latency_ms = None
        self._catalog = None
        self._catalog_until = 0.0
        self._catalog_lock = None
        self._slots = None

    @property
    def retry_in(self):
        return max(0, self._blocked_until - monotonic())

    def diagnostics(self):
        now = monotonic()
        wait = max(0, self._blocked_until - now)
        tokens = min(4, self._tokens + (now - self._updated) * 4)
        return {
            "name": "Binance REST",
            "status": "Beklemede"
            if wait
            else "Hata"
            if self._failures
            else ("Hazır" if self._latency_ms is not None else "İstek bekliyor"),
            "latency_ms": self._latency_ms,
            "quota": f"Yerel bütçe {tokens:.1f}/4 · 4 istek/sn",
            "circuit": f"{wait:.0f} sn bekleme" if wait else "İstek kabul ediyor",
        }

    async def close(self):
        if self._client is not None:
            await self._client.aclose()
            self._client = None
        self._catalog_lock = None
        self._slots = None

    async def symbol_catalog(self):
        if self._catalog is not None and monotonic() < self._catalog_until:
            return self._catalog
        if self._catalog_lock is None:
            self._catalog_lock = asyncio.Lock()
        async with self._catalog_lock:
            if self._catalog is not None and monotonic() < self._catalog_until:
                return self._catalog
            payload = await self._request(
                "/api/v3/exchangeInfo",
                {"permissions": "SPOT", "showPermissionSets": "false", "symbolStatus": "TRADING"},
            )
            metadata = {}
            for row in payload["symbols"]:
                if (
                    row.get("quoteAsset") != "USDT"
                    or row.get("status") != "TRADING"
                    or not row.get("isSpotTradingAllowed")
                ):
                    continue
                tick = next(
                    (
                        f.get("tickSize")
                        for f in row["filters"]
                        if f.get("filterType") == "PRICE_FILTER"
                    ),
                    None,
                )
                metadata[row["symbol"]] = {
                    "baseAsset": row["baseAsset"],
                    "quoteAsset": row["quoteAsset"],
                    "tickSize": tick,
                }
            self._catalog = {
                "count": len(metadata),
                "symbols": sorted(metadata),
                "metadata": metadata,
            }
            self._catalog_until = monotonic() + 3600
            return self._catalog

    async def _request(self, path, params):
        # Never let requests queue behind HTTPX's four connections after
        # admission. Each waiter checks the latest cooldown before dispatch.
        if self._slots is None:
            self._slots = asyncio.Semaphore(4)
        async with self._slots:
            return await self._dispatch(path, params)

    async def _dispatch(self, path, params):
        # One event loop owns admission. No await between refill and debit.
        while True:
            now = monotonic()
            if now < self._blocked_until:
                raise BinanceUnavailable("Binance erişimi geçici olarak beklemede.")
            rate = 2.5 if now < self._slow_until else 4
            self._tokens = min(4.0, self._tokens + (now - self._updated) * rate)
            self._updated = now
            if self._tokens >= 1:
                self._tokens -= 1
                break
            await asyncio.sleep((1 - self._tokens) / rate)
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url="https://data-api.binance.vision",
                timeout=8,
                limits=httpx.Limits(max_connections=4, max_keepalive_connections=4),
            )
        try:
            start = monotonic()
            response = await self._client.get(path, params=params)
            self._latency_ms = round((monotonic() - start) * 1000, 1)
            weight = response.headers.get("X-MBX-USED-WEIGHT-1M", "")
            if weight.isascii() and weight.isdigit() and len(weight) < 10 and int(weight) > 1500:
                self._slow_until = monotonic() + 60
            if response.status_code in (418, 429):
                retry = response.headers.get("Retry-After", "").strip()
                if retry.isascii() and retry.isdigit() and len(retry) < 10:
                    delay = int(retry)
                else:
                    try:
                        delay = (parsedate_to_datetime(retry) - datetime.now(UTC)).total_seconds()
                    except (ValueError, TypeError, OverflowError):
                        delay = 60
                self._blocked_until = max(self._blocked_until, monotonic() + max(1, delay))
                raise BinanceUnavailable("Binance istek kotası doldu.")
            if response.status_code == 400:
                error = response.json()
                if isinstance(error, dict) and error.get("code") == -1121:
                    raise BinanceSymbolUnavailable("Binance sembolü bulunamadı.")
            response.raise_for_status()
            payload = response.json()
        except BinanceSymbolUnavailable:
            raise
        except (httpx.HTTPError, ValueError) as exc:
            self._failures += 1
            if self._failures >= 3:
                self._blocked_until = max(self._blocked_until, monotonic() + 30)
            raise BinanceUnavailable("Binance piyasa verisi alınamadı.") from exc
        self._failures = 0
        return payload

    def metrics(self, symbols):
        output = {}
        now = datetime.now(UTC)
        for symbol in symbols:
            row = self.stream.get_ticker(symbol)
            if not row:
                continue
            age = (now - datetime.fromisoformat(row["timestamp"])).total_seconds()
            if not 0 <= age <= 90:
                continue
            output[symbol] = {
                "latest_price": row["price"],
                "change_pct": row["priceChangePercent"],
                "perf_7d": None,
                "perf_30d": None,
                "source": "binance_24h",
                "observed_at": row["timestamp"],
                "entitlement": "LIVE",
            }
        return output

    async def native_klines(self, symbol, interval, count, end=None):
        if isinstance(symbol, str) and not symbol.isascii() and CRYPTO_PAIR.fullmatch(symbol):
            if symbol not in (await self.symbol_catalog())["metadata"]:
                raise BinanceSymbolUnavailable("Unknown Binance Spot symbol")
        else:
            symbol = normalize_stream_symbol(symbol)
        params = {"symbol": symbol, "interval": interval, "limit": count}
        if end is not None:
            params["endTime"] = end
        page = await self._request("/api/v3/klines", params)
        if not isinstance(page, list) or len(page) > count:
            raise BinanceUnavailable("Binance mum sayfası geçersiz.")
        if any(
            not isinstance(row, list) or len(row) < 6 or type(row[0]) is not int or row[0] < 0
            for row in page
        ):
            raise BinanceUnavailable("Binance mum biçimi geçersiz.")
        if page and end is not None and page[-1][0] > end:
            raise BinanceUnavailable("Binance mum sayfası geçersiz.")
        return page

    async def candles(self, symbol, timeframe, limit, before=None):
        interval, factor = candle_interval(timeframe)
        # The left edge may start in the middle of a derived interval.
        requested = limit * factor + factor - 1
        pages = await self._history_pages(symbol, interval, requested, before)
        exhausted = sum(len(page) for page in pages) < requested
        return self._aggregate(pages, interval, factor, limit, before, exhausted=exhausted)

    async def tracker_candles(self, symbol, requests):
        return await self.candles_many(symbol, requests, tracker=True)

    async def candles_many(self, symbol, requests, *, tracker=False):
        """Fetch each base interval once for the requested history in a seed batch."""
        groups = defaultdict(list)
        for timeframe, limit in requests.items():
            interval, factor = (
                tracker_interval(timeframe) if tracker else candle_interval(timeframe)
            )
            groups[interval].append((timeframe, factor, limit))

        async def fetch_group(interval, group):
            count = max(limit * factor + factor - 1 for _, factor, limit in group)
            try:
                pages = await self._history_pages(symbol, interval, count, None)
            except (BinanceUnavailable, BinanceSymbolUnavailable):
                return {}
            exhausted = sum(len(page) for page in pages) < count
            out = {}
            for timeframe, factor, limit in group:
                try:
                    out[timeframe] = self._aggregate(
                        pages, interval, factor, limit, None, exhausted=exhausted
                    )
                except BinanceUnavailable:
                    continue
            return out

        parts = await asyncio.gather(
            *(fetch_group(interval, group) for interval, group in groups.items())
        )
        return {timeframe: bars for part in parts for timeframe, bars in part.items()}

    async def _history_pages(self, symbol, interval, remaining, before):
        end = before - 1 if before is not None else None
        pages = []
        while remaining:
            count = min(1000, remaining)
            page = await self.native_klines(symbol, interval, count, end)
            if not page:
                break
            pages.append(page)
            remaining -= len(page)
            end = page[0][0] - 1
            if len(page) < count:
                break
        return pages

    @staticmethod
    def _aggregate(pages, interval, factor, limit, before, *, exhausted=False):
        remaining = limit * factor + factor - 1
        selected_pages = []
        for page in pages:
            if remaining <= 0:
                break
            selected_pages.append(page if len(page) <= remaining else page[-remaining:])
            remaining -= len(page)
        # When Binance returned fewer bars than requested and this timeframe consumes
        # the full fetched prefix, the earliest bar is the true listing bar (keep it
        # like TradingView). Otherwise drop a truncated left page-boundary fragment.
        at_listing = exhausted and remaining > 0
        bars = []
        last_open = -1
        last_base = None
        for page in reversed(selected_pages):
            for row in page:
                stamp = row[0]
                if stamp <= last_open:
                    raise BinanceUnavailable("Binance mum sırası geçersiz.")
                last_open = stamp
                start = group_start(stamp, interval, factor)
                if before is not None and start >= before:
                    continue
                try:
                    o, h, low, c, v = map(float, row[1:6])
                except (ValueError, OverflowError, TypeError):
                    raise BinanceUnavailable("Binance mum değeri geçersiz.") from None
                if (
                    not all(map(math.isfinite, (o, h, low, c, v)))
                    or v < 0
                    or not 0 < low <= min(o, c) <= max(o, c) <= h
                ):
                    raise BinanceUnavailable("Binance mum değeri geçersiz.")
                if not bars or start != bars[-1][0]:
                    # Skip a truncated page-boundary fragment, but keep the coin's true
                    # listing bar and later groups opening after a maintenance halt.
                    if not bars and start != stamp and not at_listing:
                        continue
                    bars.append([start, o, h, low, c, v])
                else:
                    bar = bars[-1]
                    bar[2] = max(bar[2], h)
                    bar[3] = min(bar[3], low)
                    bar[4] = c
                    bar[5] += v
                if factor > 1 and interval in ("1d", "1w", "1M"):
                    last_base = {"last_base_open_ms": stamp, "last_base_volume": v}
        fmt = "%Y-%m-%d %H:%M" if interval.endswith(("h", "m")) else "%Y-%m-%d"
        result = [
            {
                "time": datetime.fromtimestamp(t / 1000, UTC).strftime(fmt),
                "open": o,
                "high": h,
                "low": low,
                "close": c,
                "volume": v,
            }
            for t, o, h, low, c, v in bars[-limit:]
        ]
        if last_base and result and before is None:
            result[-1].update(last_base)
        return result


def candle_interval(timeframe):
    native = {
        "1m",
        "3m",
        "5m",
        "15m",
        "30m",
        "1h",
        "2h",
        "4h",
        "6h",
        "8h",
        "12h",
        "1d",
        "1w",
        "1M",
    }
    if timeframe in native:
        return timeframe, 1
    derived = {
        "18h": ("6h", 3),
        "2d": ("1d", 2),
        "3d": ("1d", 3),
        "4d": ("1d", 4),
        "5d": ("1d", 5),
        "6d": ("1d", 6),
        "7d": ("1d", 7),
        "1wk": ("1w", 1),
        "2wk": ("1w", 2),
        "3wk": ("1w", 3),
        "1mo": ("1M", 1),
        "2mo": ("1M", 2),
        "3mo": ("1M", 3),
    }
    if timeframe not in derived:
        raise ValueError("Desteklenmeyen Binance periyodu.")
    return derived[timeframe]


def tracker_interval(timeframe):
    return {"30m": ("15m", 2), "2h": ("1h", 2), "4h": ("1h", 4)}.get(
        timeframe, candle_interval(timeframe)
    )


def group_start(stamp, interval, factor):
    if factor == 1:
        return stamp
    if interval == "1M":
        date = datetime.fromtimestamp(stamp / 1000, UTC)
        index = (date.year - 1970) * 12 + date.month - 1
        year, month = divmod(index - index % factor, 12)
        return int(datetime(1970 + year, month + 1, 1, tzinfo=UTC).timestamp() * 1000)
    unit = {"15m": 900_000, "1h": 3600_000, "6h": 21_600_000, "1d": 86_400_000, "1w": 604_800_000}[
        interval
    ]
    anchor = 0
    if interval in ("1d", "1w"):
        opened = datetime.fromtimestamp(stamp / 1000, UTC)
        first = datetime(opened.year, 1, 1, tzinfo=UTC)
        anchor = int(first.timestamp()) * 1000
        if interval == "1w":
            # Binance weekly candles open on Monday. January's leading
            # days belong to the last Monday of the preceding year.
            anchor += (-first.weekday()) % 7 * 86_400_000
    return stamp - (stamp - anchor) % (unit * factor)


market_gateway = BinanceMarketGateway()
