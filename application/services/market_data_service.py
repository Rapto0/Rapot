from __future__ import annotations

import asyncio
import math
from collections.abc import Callable
from contextlib import suppress
from datetime import datetime, timedelta
from typing import Any

from fastapi import HTTPException

from api.providers.market_data_provider import MarketDataProvider
from domain.market_providers import BIST_DELAY_SECONDS
from infrastructure.binance_market_gateway import BinanceUnavailable
from infrastructure.providers.exchange_calendar import ISTANBUL
from infrastructure.providers.market_registry import market_providers

_MARKET_OVERVIEW_SYMBOLS = {"bist": "XU100.IS", "crypto": "BTC-USD"}
_MARKET_INDEX_DISPLAY_NAMES = {
    "^GSPC": "S&P 500",
    "^NDX": "Nasdaq 100",
    "XU100.IS": "BIST 100",
    "^VIX": "VIX",
    "DX-Y.NYB": "DXY",
    "TRY=X": "USD/TRY",
    "XAUUSD=X": "XAUUSD",
    "XAGUSD=X": "XAGUSD",
    "GC=F": "XAUUSD",
    "SI=F": "XAGUSD",
}
_MARKET_TICKER_SYMBOLS = [
    {"symbol": "XU100.IS", "name": "BIST 100"},
    {"symbol": "THYAO.IS", "name": "THY"},
    {"symbol": "GARAN.IS", "name": "Garanti"},
    {"symbol": "AKBNK.IS", "name": "Akbank"},
    {"symbol": "BTC-USD", "name": "Bitcoin"},
    {"symbol": "ETH-USD", "name": "Ethereum"},
]


def _delayed_bist_rows(data, duration_minutes=None, *, now=None):
    """Legacy rows with only a date are safe once that local date is over."""
    if data is None or data.empty:
        return data
    from pandas import DatetimeIndex

    if not isinstance(data.index, DatetimeIndex):
        return data.iloc[0:0]
    now = now or datetime.now(ISTANBUL)
    index = data.index
    if index.tz is None:
        index = index.tz_localize(ISTANBUL if duration_minutes is None else "UTC")
    index = index.tz_convert(ISTANBUL)
    if duration_minutes is None:
        return data[index.date < now.astimezone(ISTANBUL).date()]
    cutoff = now - timedelta(seconds=BIST_DELAY_SECONDS, minutes=duration_minutes)
    return data[index <= cutoff]


async def build_market_overview_payload(
    *,
    provider: MarketDataProvider,
) -> dict[str, dict[str, Any]]:
    data: dict[str, dict[str, Any]] = {}

    for key, symbol in _MARKET_OVERVIEW_SYMBOLS.items():
        minutes = 15
        df = await asyncio.to_thread(
            provider.fetch_history_with_fallback,
            symbol,
            period="1d",
            fallback_period="5d",
            interval="15m",
        )
        if df.empty:
            minutes = 60
            df = await asyncio.to_thread(
                provider.fetch_history_with_fallback,
                symbol,
                period="5d",
                fallback_period=None,
                interval="60m",
            )

        if key == "bist":
            df = _delayed_bist_rows(df, minutes)
        history = []
        if not df.empty:
            current_value = float(df["Close"].iloc[-1])
            first_value = float(df["Open"].iloc[0])
            change_percent = ((current_value - first_value) / first_value) * 100

            for index, row in df.iterrows():
                history.append({"time": index.strftime("%H:%M"), "value": float(row["Close"])})

            data[key] = {
                "currentValue": current_value,
                "change": change_percent,
                "history": history,
            }
        else:
            data[key] = {"currentValue": 0, "change": 0, "history": []}

    return data


async def build_market_indices_payload(
    *,
    symbols: list[str],
    market_index_cache: dict[str, tuple[datetime, dict[str, float | str | list[float]]]],
    market_index_cache_ttl: timedelta,
    market_index_canonical: dict[str, str],
    market_index_fallbacks: dict[str, str],
    provider: MarketDataProvider,
) -> list[dict[str, float | str | list[float]]]:
    unique_symbols = []
    for raw_symbol in symbols:
        normalized = raw_symbol.strip().upper().lstrip("$")
        if not normalized:
            continue
        if normalized in unique_symbols:
            continue
        unique_symbols.append(normalized)

    unique_symbols = unique_symbols[:30]

    items: list[dict[str, float | str | list[float]]] = []
    now = datetime.now()
    for ticker_symbol in unique_symbols:
        cached = market_index_cache.get(ticker_symbol)
        if cached and now - cached[0] <= market_index_cache_ttl:
            items.append(dict(cached[1]))
            continue

        canonical_symbol = market_index_canonical.get(ticker_symbol, ticker_symbol)
        candidate_symbols = [canonical_symbol]
        fallback_symbol = market_index_fallbacks.get(canonical_symbol)
        if fallback_symbol and fallback_symbol not in candidate_symbols:
            candidate_symbols.append(fallback_symbol)

        hist = None
        for candidate in candidate_symbols:
            hist = await asyncio.to_thread(
                provider.fetch_history_with_fallback,
                candidate,
                period="2d",
                fallback_period="5d",
                interval=None,
            )
            if ticker_symbol.endswith(".IS"):
                hist = _delayed_bist_rows(hist)
            if not hist.empty:
                break

        if hist is None or hist.empty:
            continue

        close_series = hist.get("Close")
        open_series = hist.get("Open")
        if close_series is None:
            continue

        close_values = close_series.dropna()
        if close_values.empty:
            continue

        current_price = float(close_values.iloc[-1])
        if not math.isfinite(current_price):
            continue

        if len(close_values) > 1:
            previous_close = float(close_values.iloc[-2])
        elif open_series is not None and not open_series.dropna().empty:
            previous_close = float(open_series.dropna().iloc[-1])
        else:
            previous_close = current_price

        if not math.isfinite(previous_close):
            previous_close = current_price

        change_percent = (
            ((current_price - previous_close) / previous_close) * 100 if previous_close else 0.0
        )

        item: dict[str, float | str | list[float]] = {
            "symbol": ticker_symbol,
            "history": [float(v) for v in close_values.tail(32) if math.isfinite(v)],
            "regularMarketPrice": current_price,
            "regularMarketChangePercent": change_percent,
            "shortName": _MARKET_INDEX_DISPLAY_NAMES.get(ticker_symbol, ticker_symbol),
        }
        if {"Low", "High"} <= set(hist.columns):
            with suppress(ValueError, TypeError, IndexError):
                latest = hist.dropna(subset=["Close"]).iloc[-1]
                low, high = float(latest["Low"]), float(latest["High"])
                if math.isfinite(low) and math.isfinite(high) and low <= current_price <= high:
                    item["regularMarketDayLow"] = low
                    item["regularMarketDayHigh"] = high
        market_index_cache[ticker_symbol] = (now, item)
        items.append(item)

    return items


async def build_market_ticker_payload(
    *,
    provider: MarketDataProvider,
) -> list[dict[str, float | str]]:
    tickers = []
    for item in _MARKET_TICKER_SYMBOLS:
        s_symbol = item["symbol"]
        hist = await asyncio.to_thread(
            provider.fetch_history_with_fallback,
            s_symbol,
            period="2d",
            fallback_period=None,
            interval=None,
        )

        if s_symbol.endswith(".IS"):
            hist = _delayed_bist_rows(hist)
        if not hist.empty and len(hist) >= 1:
            current_price = float(hist["Close"].iloc[-1])
            prev_close = (
                float(hist["Close"].iloc[-2]) if len(hist) > 1 else float(hist["Open"].iloc[0])
            )

            change = current_price - prev_close
            change_percent = (change / prev_close) * 100

            tickers.append(
                {
                    "symbol": s_symbol.replace(".IS", "").replace("-USD", "USDT"),
                    "name": item["name"],
                    "price": current_price,
                    "change": change,
                    "changePercent": change_percent,
                }
            )

    return tickers


async def build_market_metrics_payload(
    *,
    keys: list[str] | None,
    extract_close_series_from_download: Callable[..., Any],
    calculate_market_metric_payload: Callable[..., Any],
    provider: MarketDataProvider,
    logger: Any,
) -> dict[str, dict[str, float | None | str]]:
    normalized_keys = []
    for item in keys or []:
        if not item or ":" not in item:
            continue
        market_raw, symbol_raw = item.split(":", 1)
        market = "BIST" if market_raw.strip().upper() == "BIST" else "Kripto"
        symbol = symbol_raw.strip().upper()
        if not symbol:
            continue
        normalized_keys.append(f"{market}:{symbol}")

    normalized_keys = list(dict.fromkeys(normalized_keys))[:600]
    if not normalized_keys:
        return {}

    groups: dict[str, list[tuple[str, str]]] = {"BIST": [], "Kripto": []}
    for item in normalized_keys:
        market, symbol = item.split(":", 1)
        if market == "BIST":
            ticker = symbol if symbol.endswith(".IS") else f"{symbol}.IS"
            groups["BIST"].append((item, ticker))
        else:
            if symbol.endswith("USDT"):
                ticker = symbol.replace("USDT", "-USD")
            elif "-" in symbol:
                ticker = symbol
            else:
                ticker = f"{symbol}-USD"
            groups["Kripto"].append((item, ticker))

    metrics: dict[str, dict[str, float | None | str]] = {}

    for market, items in groups.items():
        if not items:
            continue
        tickers = [ticker for _, ticker in items]
        try:
            download_df = await asyncio.to_thread(
                provider.fetch_yfinance_download,
                tickers if len(tickers) > 1 else tickers[0],
            )
        except Exception:
            logger.exception("Market metrics download error (%s).", market)
            continue

        for key_name, ticker in items:
            close_series = extract_close_series_from_download(download_df, ticker)
            if market == "BIST":
                close_series = _delayed_bist_rows(close_series)
            payload = calculate_market_metric_payload(close_series)
            if payload:
                payload["source"] = "yfinance_batch"
                metrics[key_name] = payload

        missing_items = [
            (key_name, ticker) for key_name, ticker in items if key_name not in metrics
        ]
        for key_name, ticker in missing_items:
            try:
                single_hist = await asyncio.to_thread(
                    provider.fetch_history_with_fallback,
                    ticker,
                    period="3mo",
                    fallback_period=None,
                    interval="1d",
                )
                close_series = extract_close_series_from_download(single_hist, ticker)
                if market == "BIST":
                    close_series = _delayed_bist_rows(close_series)
                payload = calculate_market_metric_payload(close_series)
                if payload:
                    payload["source"] = "yfinance_single"
                    metrics[key_name] = payload
            except Exception:
                continue

    missing_crypto = [item for item, _ in groups["Kripto"] if item not in metrics]
    if missing_crypto:
        symbols = [item.split(":", 1)[1] for item in missing_crypto]
        binance_metrics = provider.fetch_binance_24h_metrics(symbols)
        for key_name in missing_crypto:
            symbol = provider.normalize_binance_symbol(key_name.split(":", 1)[1])
            payload = binance_metrics.get(symbol)
            if payload:
                metrics[key_name] = payload

    return metrics


async def build_candles_payload(
    *,
    symbol: str,
    market_type: str,
    timeframe: str,
    limit: int,
    provider: MarketDataProvider,
    logger: Any,
    before: int | None = None,
) -> dict[str, Any]:
    symbol = symbol.upper()
    limit = min(limit, 2000)

    raw_timeframe = timeframe.strip()
    timeframe_aliases = {
        "GUNLUK": "1d",
        "GÜNLÜK": "1d",
        "D": "1d",
        "HAFTALIK": "1wk",
        "W": "1wk",
        "2 HAFTALIK": "2wk",
        "3 HAFTALIK": "3wk",
        "AYLIK": "1mo",
        "M": "1mo",
    }
    timeframe = timeframe_aliases.get(raw_timeframe.upper(), raw_timeframe.lower())

    if market_type.upper() in {"KRIPTO", "CRYPTO"}:
        if raw_timeframe in {"1M", "2M", "3M"}:
            timeframe = raw_timeframe[0] + "mo"
        timeframe = {"1w": "1wk", "2w": "2wk", "3w": "3wk"}.get(timeframe, timeframe)
        try:
            candles = await market_providers.crypto_history.candles(
                symbol, timeframe, limit, before
            )
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except BinanceUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        return {
            "symbol": symbol,
            "timeframe": timeframe,
            "market_type": market_type,
            "source": "binance",
            "entitlement": "LIVE",
            "count": len(candles),
            "candles": candles,
        }
    if market_type != "BIST" or before is not None:
        raise HTTPException(422, "Bu piyasa veya geçmiş sayfalama seçimi desteklenmiyor.")

    if timeframe not in {
        "15m",
        "30m",
        "1h",
        "2h",
        "4h",
        "8h",
        "12h",
        "1d",
        "2d",
        "3d",
        "4d",
        "5d",
        "6d",
        "1wk",
        "2wk",
        "3wk",
        "1mo",
        "2mo",
        "3mo",
    }:
        raise HTTPException(422, "BIST geçmiş kaynağı bu periyodu desteklemiyor.")
    return await asyncio.to_thread(
        _build_legacy_bist_candles,
        symbol=symbol,
        timeframe=timeframe,
        limit=limit,
        provider=provider,
        logger=logger,
    )


def _build_legacy_bist_candles(*, symbol, timeframe, limit, provider, logger):
    market_type = "BIST"
    is_intraday = timeframe in ["15m", "30m", "1h", "2h", "4h", "8h", "12h"]
    df = None
    source = "cache"

    try:
        if is_intraday:
            try:
                import pytz

                yf_symbol = symbol + ".IS" if not symbol.endswith(".IS") else symbol
                if timeframe in ["15m", "30m", "1h"]:
                    yf_interval = "15m"
                    period = "60d"
                else:
                    yf_interval = "1h"
                    period = "730d"

                df = provider.fetch_history_with_fallback(
                    yf_symbol,
                    period=period,
                    fallback_period=None,
                    interval=yf_interval,
                    auto_adjust=False,
                    actions=False,
                )

                if df is not None and not df.empty:
                    turkey_tz = pytz.timezone("Europe/Istanbul")
                    if hasattr(df.index, "tz") and df.index.tz is not None:
                        df.index = df.index.tz_convert(turkey_tz)
                    else:
                        with suppress(Exception):
                            df.index = df.index.tz_localize("UTC").tz_convert(turkey_tz)

                    df = df[df.index.dayofweek < 5]
                    session_mask = (
                        (df.index.hour > 10) | ((df.index.hour == 10) & (df.index.minute >= 0))
                    ) & (df.index.hour < 18)
                    df = df[session_mask]
                    df = _delayed_bist_rows(df, 15 if yf_interval == "15m" else 60)

                    agg_map = {
                        "Open": "first",
                        "High": "max",
                        "Low": "min",
                        "Close": "last",
                        "Volume": "sum",
                    }

                    intraday_rule_map = {
                        "30m": "30min",
                        "1h": "1h",
                        "2h": "2h",
                        "4h": "4h",
                        "8h": "8h",
                        "12h": "12h",
                    }
                    rule = intraday_rule_map.get(timeframe)
                    if rule:
                        df = (
                            df.resample(
                                rule,
                                label="left",
                                closed="left",
                                origin="start_day",
                                offset="10h",
                            )
                            .agg(agg_map)
                            .dropna()
                        )

                    session_start_mask = (
                        (df.index.hour > 10) | ((df.index.hour == 10) & (df.index.minute >= 0))
                    ) & (df.index.hour < 18)
                    df = df[session_start_mask]

                    source = (
                        "yfinance_intraday_session_resampled"
                        if timeframe != yf_interval
                        else "yfinance_intraday_session"
                    )
            except Exception:
                logger.exception("yfinance intraday error for %s.", symbol)
                df = None

        if is_intraday and (df is None or df.empty):
            raise HTTPException(503, "İstenen seansta gün içi BIST mumu alınamadı.")

        if df is None or df.empty:
            try:
                from price_cache import BIST_HISTORY_START, cached_get_bist_data

                df = cached_get_bist_data(symbol, BIST_HISTORY_START)
                if df is not None and not df.empty:
                    source = str(df.attrs.get("source_hint", "cache"))
            except Exception:
                logger.exception("BIST history error for %s.", symbol)
                df = None

        if df is None or df.empty:
            yf_symbol = symbol if symbol.endswith(".IS") else symbol + ".IS"

            df = provider.fetch_history_with_fallback(
                yf_symbol,
                period="max",
                fallback_period=None,
                interval="1d",
            )
            source = "yfinance"

            if df is None or df.empty:
                raise HTTPException(status_code=404, detail=f"{symbol} için veri bulunamadı")

        if not is_intraday and df is not None and not df.empty:
            df = _delayed_bist_rows(df)
            try:
                from data_loader import resample_market_data

                resampled = resample_market_data(df, timeframe, market_type)
                if resampled is not None and not resampled.empty:
                    df = resampled
                    if timeframe != "1d":
                        source = f"{source}_market_custom"
            except Exception:
                logger.exception("Resample error for %s (%s).", symbol, timeframe)

        import pytz

        turkey_tz = pytz.timezone("Europe/Istanbul")
        candles = []
        if df is not None and not df.empty:
            df_tail = df.tail(limit)
            for index, row in df_tail.iterrows():
                ts = index
                if is_intraday:
                    if hasattr(ts, "tzinfo") and ts.tzinfo is not None:
                        ts = ts.astimezone(turkey_tz)
                    elif hasattr(ts, "tz_localize"):
                        with suppress(Exception):
                            ts = ts.tz_localize("UTC").tz_convert(turkey_tz)
                    time_val = ts.strftime("%Y-%m-%d %H:%M")
                else:
                    time_val = ts.strftime("%Y-%m-%d")

                candles.append(
                    {
                        "time": time_val,
                        "open": float(row.get("Open", row.get("open", 0))),
                        "high": float(row.get("High", row.get("high", 0))),
                        "low": float(row.get("Low", row.get("low", 0))),
                        "close": float(row.get("Close", row.get("close", 0))),
                        "volume": int(row.get("Volume", row.get("volume", 0))),
                    }
                )

        return {
            "symbol": symbol,
            "market_type": market_type,
            "timeframe": timeframe,
            "source": source,
            "entitlement": "UNCONFIGURED" if is_intraday else "EOD",
            "count": len(candles),
            "candles": candles,
        }

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Candle error for %s.", symbol)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
