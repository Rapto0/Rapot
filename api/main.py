"""
Otonom Analiz - FastAPI REST API
Piyasa verisi, kullanıcı alarmları ve manuel analize erişim sağlar.

Kullanım:
    uvicorn api.main:app --reload --port 8000
"""

import asyncio
import json
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

import yfinance as yf  # noqa: E402
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from pydantic import BaseModel, ConfigDict  # noqa: E402
from slowapi import _rate_limit_exceeded_handler  # noqa: E402
from slowapi.errors import RateLimitExceeded  # noqa: E402

from ai_schema import AIAnalysisPayload, AIResponseSchemaError, parse_ai_payload
from api.auth import get_current_admin_user, get_current_user
from api.contracts.health_contract import build_health_payload  # noqa: E402
from api.private_data_access import PrivateDataAccessMiddleware
from api.rate_limit import limiter  # noqa: E402
from api.realtime import router as realtime_router  # noqa: E402
from api.routes.advanced_alarm_routes import router as advanced_alarm_router
from api.routes.alarm_routes import router as alarm_router
from api.routes.auth_routes import router as auth_router  # noqa: E402
from api.routes.calendar_routes import router as calendar_router  # noqa: E402
from api.routes.research_routes import router as research_router
from api.routes.retired_history_routes import router as retired_history_router
from api.routes.rsi_tracker_routes import router as rsi_tracker_router
from api.routes.screener_routes import router as screener_router
from api.routes.symbols_routes import router as symbols_router  # noqa: E402
from api.routes.system_routes import router as system_router  # noqa: E402
from api.runtime.advanced_alarms import start_advanced_alarms, stop_advanced_alarms
from api.runtime.realtime_bootstrap import (  # noqa: E402
    start_realtime_services as runtime_start_realtime_services,
)
from api.runtime.realtime_bootstrap import (  # noqa: E402
    stop_realtime_services as runtime_stop_realtime_services,
)
from api.runtime.server_alarms import start_server_alarms, stop_server_alarms
from api.runtime.tracker_history import crypto_tracker_display_runtime, tracker_history_runtime
from domain.market_providers import ProviderCapabilities
from infrastructure.binance_market_gateway import market_gateway
from infrastructure.providers.bist_daily import MarketSourceError
from infrastructure.providers.market_registry import market_providers
from logger import get_logger  # noqa: E402
from settings import settings  # noqa: E402
from strategy_inspector import (  # noqa: E402
    StrategyInspectorError,
    build_strategy_ai_payload,
    inspect_strategy,
    normalize_inspector_timeframe,
)

# Başlangıç zamanı
_start_time = datetime.now()

from contextlib import asynccontextmanager, suppress  # noqa: E402

CORS_ALLOW_ORIGINS = settings.cors_origins_list
# Credentials + wildcard kombinasyonu tarayici tarafinda desteklenmez.
CORS_ALLOW_CREDENTIALS = bool(settings.cors_allow_credentials)
if "*" in CORS_ALLOW_ORIGINS:
    CORS_ALLOW_CREDENTIALS = False

logger = get_logger(__name__)

_RUNTIME_STATE = {
    "db_ready": False,
    "realtime_ready": False,
    "realtime_error": None,
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Own realtime market data and persistent website alarms for the API lifetime.
    """
    _run_startup_sequence()
    await _start_realtime_services()
    try:
        await start_server_alarms()
        await start_advanced_alarms()
    except BaseException:
        await stop_advanced_alarms()
        await stop_server_alarms()
        await _stop_realtime_services()
        raise

    try:
        async with (
            crypto_tracker_display_runtime(app, settings),
            tracker_history_runtime(app, settings),
        ):
            yield
    finally:
        try:
            try:
                await stop_advanced_alarms()
            finally:
                await stop_server_alarms()
        finally:
            await _stop_realtime_services()
        logger.info("API shutting down.")
        logger.info("Otonom Analiz API kapatildi")


# FastAPI uygulaması
app = FastAPI(
    title="Otonom Analiz API",
    description="7/24 Finansal Sinyal ve Analiz REST API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Rate Limit Handler
app.state.limiter = limiter
app.add_middleware(PrivateDataAccessMiddleware)
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS - Frontend erişimi için
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOW_ORIGINS,
    allow_credentials=CORS_ALLOW_CREDENTIALS,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Next-Log-Cursor"],
)

# Include Real-time WebSocket Router
app.include_router(realtime_router)
app.include_router(rsi_tracker_router)
app.include_router(screener_router)
app.include_router(research_router)
app.include_router(auth_router)
app.include_router(advanced_alarm_router)
app.include_router(calendar_router)
app.include_router(symbols_router)
app.include_router(system_router)
app.include_router(retired_history_router)
app.include_router(alarm_router)


def private_openapi():
    """Document the same default-deny boundary enforced by the ASGI middleware."""
    from fastapi.openapi.utils import get_openapi

    from api.private_data_access import PUBLIC_PATHS

    if app.openapi_schema is None:
        schema = get_openapi(
            title=app.title, version=app.version, description=app.description, routes=app.routes
        )
        for path, methods in schema["paths"].items():
            if path not in PUBLIC_PATHS:
                for operation in methods.values():
                    if isinstance(operation, dict) and "responses" in operation:
                        operation["security"] = [{"HTTPBearer": []}]
                        operation["x-access-role"] = "admin"
        app.openapi_schema = schema
    return app.openapi_schema


app.openapi = private_openapi

# ==================== SCHEMAS ====================


class HealthResponse(BaseModel):
    """Sağlık kontrolü yanıtı."""

    status: str
    uptime_seconds: float
    uptime_human: str
    database: str
    realtime: str
    version: str
    timestamp: str


class StrategyInspectorTimeframeResponse(BaseModel):
    """Single timeframe inspection row."""

    code: str
    source: str | None = None
    data_version: str | None = None
    candle_end: str | None = None
    provider_time: str | None = None
    received_at: str | None = None
    forming: bool | None = None
    warmup_reason: str | None = None
    label: str
    available: bool
    signal_status: str
    reason: str | None = None
    price: float | int | None = None
    date: str | None = None
    active_indicators: str | None = None
    primary_score: str | None = None
    primary_score_label: str
    secondary_score: str | None = None
    secondary_score_label: str
    raw_score: str | None = None
    indicators: dict[str, float | int | str | None]


class StrategyInspectorResponse(BaseModel):
    """Strategy inspector response."""

    symbol: str
    market_type: str
    strategy: str
    indicator_order: list[str]
    indicator_labels: dict[str, str]
    generated_at: str
    timeframes: list[StrategyInspectorTimeframeResponse]


class MarketAnalysisResponse(BaseModel):
    """Manual AI analysis response."""

    symbol: str
    market_type: str
    strategy: str
    timeframe: str
    score: str
    summary: str
    structured_analysis: dict
    inspection: StrategyInspectorResponse
    updated_at: str


class TradeResponse(BaseModel):
    """Trade yanıtı."""

    id: int
    symbol: str
    market_type: str
    direction: str
    price: float
    quantity: float
    pnl: float | None
    status: str
    created_at: str | None = None

    model_config = ConfigDict(from_attributes=True)


class StatsResponse(BaseModel):
    """İstatistik yanıtı."""

    total_trades: int
    open_trades: int
    closed_trades: int
    total_pnl: float
    realized_pnl_by_currency: dict[Literal["TRY", "USDT"], float | None]
    win_rate: float


class OpenTradeExposureResponse(BaseModel):
    currency: Literal["TRY", "USDT"] | None
    symbol: str | None
    positions: int
    priceable: int
    net_quantity: float | None
    net_cost: float | None


class TradePnlPoint(BaseModel):
    time: float
    pnl: float | None


class TradeSymbolPnl(BaseModel):
    symbol: str
    pnl: float | None
    trades: int


class TradeCurrencyAnalytics(BaseModel):
    closed_trades: int
    measured_trades: int
    dated_trades: int
    chart_pnl: float | None
    max_drawdown: float | None
    drawdown_at: float | None
    curve: list[TradePnlPoint]
    symbols: list[TradeSymbolPnl]


class TradeAnalyticsResponse(BaseModel):
    currencies: dict[Literal["TRY", "USDT"], TradeCurrencyAnalytics]
    unclassified_trades: int


class AIAnalysisResponse(BaseModel):
    """AI Analiz yanıtı."""

    id: int
    signal_id: int | None = None
    symbol: str
    market_type: str
    scenario_name: str | None = None
    signal_type: str | None = None
    analysis_text: str
    technical_data: str | None = None
    provider: str | None = None
    model: str | None = None
    backend: str | None = None
    prompt_version: str | None = None
    sentiment_score: int | None = None
    sentiment_label: str | None = None
    confidence_score: int | None = None
    risk_level: str | None = None
    technical_bias: str | None = None
    technical_strength: int | None = None
    news_bias: str | None = None
    news_strength: int | None = None
    headline_count: int | None = None
    latency_ms: int | None = None
    error_code: str | None = None
    created_at: str | None = None

    model_config = ConfigDict(from_attributes=True)


class AIAnalysisDetailResponse(AIAnalysisResponse):
    structured_analysis: AIAnalysisPayload | None = None
    archived_timeframes: list[StrategyInspectorTimeframeResponse]


class MarketHistoryPointResponse(BaseModel):
    """Single market history datapoint."""

    time: str
    value: float


class MarketSeriesResponse(BaseModel):
    """Market overview row."""

    model_config = ConfigDict(extra="allow")

    currentValue: float | None
    change: float | None
    history: list[MarketHistoryPointResponse]


class MarketOverviewResponse(BaseModel):
    """Market overview payload."""

    bist: MarketSeriesResponse
    crypto: MarketSeriesResponse


class MarketIndexResponse(BaseModel):
    """Global index/ticker row for landing feed."""

    model_config = ConfigDict(extra="allow")

    symbol: str
    regularMarketPrice: float | None
    regularMarketChangePercent: float | None
    regularMarketDayLow: float | None = None
    regularMarketDayHigh: float | None = None
    history: list[float] | None = None
    shortName: str


class MarketTickerResponse(BaseModel):
    """Ticker strip row."""

    model_config = ConfigDict(extra="allow")

    symbol: str
    name: str
    price: float | None
    change: float | None
    changePercent: float | None


class MarketMetricsItemResponse(BaseModel):
    """Scanner metrics row."""

    model_config = ConfigDict(extra="allow")

    latest_price: float | None
    change_pct: float | None = None
    perf_7d: float | None = None
    perf_30d: float | None = None
    source: str | None = None


class CandlePointResponse(BaseModel):
    """Single candle row."""

    time: str
    open: float
    high: float
    low: float
    close: float
    volume: float | None
    last_base_open_ms: int | None = None
    last_base_volume: float | None = None
    last_base_closed: bool | None = None
    forming: bool = False
    incomplete: bool = False
    scheduled_short: bool = False


class CandlesResponse(BaseModel):
    """Candles endpoint response."""

    model_config = ConfigDict(extra="allow")

    symbol: str
    market_type: str
    timeframe: str
    source: str
    entitlement: Literal["LIVE", "DELAYED_15M", "EOD", "UNCONFIGURED"]
    count: int
    candles: list[CandlePointResponse]


# ==================== ENDPOINTS ====================

_MARKET_INDEX_CANONICAL = {
    # Yahoo tarafinda spot altin/gumus bazi hesaplarda 404 donebildigi icin
    # emtia futures sembollerine canonical map uyguluyoruz.
    "XAUUSD=X": "GC=F",
    "XAGUSD=X": "SI=F",
}
_MARKET_INDEX_FALLBACKS = {
    "XAUUSD=X": "GC=F",
    "XAGUSD=X": "SI=F",
}
_MARKET_INDEX_CACHE_TTL = timedelta(seconds=5)
_market_index_cache: dict[str, tuple[datetime, dict[str, float | str | list[float]]]] = {}
_MARKET_OVERVIEW_CACHE_TTL = timedelta(seconds=15)
_market_overview_cache: tuple[datetime, dict[str, dict]] | None = None
_MARKET_TICKER_CACHE_TTL = timedelta(seconds=10)
_market_ticker_cache: tuple[datetime, list[dict[str, float | str]]] | None = None
_market_data_provider = None


def _build_ai_analysis_response(analysis) -> AIAnalysisResponse:
    """AI analiz kaydını geriye uyumlu metadata ile response'a çevirir."""
    derived_metadata: dict[str, object | None] = {}
    if (
        analysis.provider is None
        or analysis.model is None
        or analysis.sentiment_label is None
        or analysis.confidence_score is None
        or analysis.risk_level is None
    ):
        try:
            from ai_analyst import extract_analysis_metadata

            derived_metadata = extract_analysis_metadata(analysis.analysis_text)
        except Exception:
            derived_metadata = {}

    return AIAnalysisResponse(
        id=analysis.id,
        signal_id=analysis.signal_id,
        symbol=analysis.symbol,
        market_type=analysis.market_type,
        scenario_name=analysis.scenario_name,
        signal_type=analysis.signal_type,
        analysis_text=analysis.analysis_text,
        technical_data=analysis.technical_data,
        provider=analysis.provider or derived_metadata.get("provider"),
        model=analysis.model or derived_metadata.get("model"),
        backend=analysis.backend or derived_metadata.get("backend"),
        prompt_version=analysis.prompt_version or derived_metadata.get("prompt_version"),
        sentiment_score=analysis.sentiment_score
        if analysis.sentiment_score is not None
        else derived_metadata.get("sentiment_score"),
        sentiment_label=analysis.sentiment_label or derived_metadata.get("sentiment_label"),
        confidence_score=analysis.confidence_score
        if analysis.confidence_score is not None
        else derived_metadata.get("confidence_score"),
        risk_level=analysis.risk_level or derived_metadata.get("risk_level"),
        technical_bias=analysis.technical_bias or derived_metadata.get("technical_bias"),
        technical_strength=analysis.technical_strength
        if analysis.technical_strength is not None
        else derived_metadata.get("technical_strength"),
        news_bias=analysis.news_bias or derived_metadata.get("news_bias"),
        news_strength=analysis.news_strength
        if analysis.news_strength is not None
        else derived_metadata.get("news_strength"),
        headline_count=analysis.headline_count
        if analysis.headline_count is not None
        else derived_metadata.get("headline_count"),
        latency_ms=analysis.latency_ms,
        error_code=analysis.error_code or derived_metadata.get("error_code"),
        created_at=analysis.created_at.replace(tzinfo=analysis.created_at.tzinfo or UTC).isoformat()
        if analysis.created_at
        else None,
    )


def _build_archived_ai_analysis(analysis) -> AIAnalysisDetailResponse:
    def read_object(value: str | None) -> dict:
        try:
            parsed = json.loads(value) if value else None
        except (TypeError, ValueError, RecursionError):
            return {}
        return parsed if isinstance(parsed, dict) else {}

    fields = read_object(analysis.analysis_text)
    structured = None
    score = fields.get("confidence_score")
    score_is_valid = type(score) is int and 0 <= score <= 100
    if score_is_valid and {"explanation", "summary", "key_levels"} <= fields.keys():
        # Keep text available even when a legacy record does not match today's schema.
        with suppress(AIResponseSchemaError):
            structured = parse_ai_payload(fields)

    snapshot = read_object(analysis.technical_data).get("matched_timeframes")
    timeframes: list[StrategyInspectorTimeframeResponse] = []
    for row in snapshot[:5] if isinstance(snapshot, list) else []:
        try:
            json.dumps(row, allow_nan=False)
            timeframes.append(StrategyInspectorTimeframeResponse.model_validate(row))
        except (ValueError, RecursionError):
            continue

    return AIAnalysisDetailResponse(
        **_build_ai_analysis_response(analysis).model_dump(),
        structured_analysis=structured,
        archived_timeframes=timeframes,
    )


def _fetch_history_with_fallback(
    symbol: str,
    *,
    period: str = "2d",
    fallback_period: str | None = "5d",
    interval: str | None = None,
    auto_adjust: bool = False,
    actions: bool = False,
):
    """Fetch yfinance history with an optional fallback period."""
    ticker = yf.Ticker(symbol)
    kwargs = {"period": period, "auto_adjust": auto_adjust, "actions": actions}
    if interval:
        kwargs["interval"] = interval
    df = ticker.history(**kwargs)
    if fallback_period and df.empty:
        kwargs["period"] = fallback_period
        df = ticker.history(**kwargs)
    return df


def _fetch_yfinance_download(tickers: str | list[str]):
    """Batch download helper for yfinance."""
    return yf.download(
        tickers=tickers,
        period="3mo",
        interval="1d",
        auto_adjust=False,
        progress=False,
        group_by="ticker",
        threads=True,
    )


# ==================== PUBLIC ENDPOINTS ====================


@app.get("/", tags=["Root"])
@limiter.limit("60/minute")
async def root(request: Request):
    """API kök endpoint."""
    return {
        "name": "Otonom Analiz API",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.get("/health", response_model=HealthResponse, tags=["System"])
@limiter.limit("60/minute")
async def health_check(request: Request, response: Response):
    """
    Sistem sağlık kontrolü.

    API uptime, realtime readiness and database connectivity.
    """
    uptime = (datetime.now() - _start_time).total_seconds()

    # Veritabanı kontrolü
    db_ok = bool(_RUNTIME_STATE.get("db_ready"))
    db_status = "error"
    if db_ok:
        try:
            from db_session import probe_database_readiness

            await asyncio.to_thread(probe_database_readiness)
            db_status = "connected"
        except Exception:
            db_ok = False
            db_status = "error"
            logger.exception("Health check DB probe failed.")

    realtime_ok = bool(_RUNTIME_STATE.get("realtime_ready"))
    realtime_status = "running" if realtime_ok else "error"

    overall_status = "healthy" if db_ok and realtime_ok else "unhealthy"
    if overall_status != "healthy":
        response.status_code = 503

    payload = build_health_payload(
        status=overall_status,
        uptime_seconds=uptime,
        database=db_status,
        realtime=realtime_status,
        version="1.0.0",
    )
    return HealthResponse(**payload)


@app.get(
    "/ops/strategy-inspector",
    response_model=StrategyInspectorResponse,
    tags=["Operations"],
    dependencies=[Depends(get_current_user)],
)
@limiter.limit("30/minute")
async def get_strategy_inspector(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=20, description="Sembol"),
    strategy: str = Query(..., description="Strateji (COMBO/HUNTER)"),
    market_type: str | None = Query(
        None,
        description="Piyasa tipi (BIST/Kripto/AUTO)",
    ),
):
    """
    Tek sembol icin strateji indikator dump'i dondurur.

    Site gösterge denetim paneli bu endpoint'i kullanir.
    """
    try:
        report = await asyncio.to_thread(
            inspect_strategy, symbol=symbol, strategy=strategy, market_type=market_type
        )
    except StrategyInspectorError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - defensive API path
        raise HTTPException(status_code=500, detail="Strategy inspector hesaplanamadi.") from exc

    return StrategyInspectorResponse(
        symbol=report["symbol"],
        market_type=report["market_type"],
        strategy=report["strategy"],
        indicator_order=list(report["indicator_order"]),
        indicator_labels=dict(report["indicator_labels"]),
        generated_at=report["generated_at"],
        timeframes=[
            StrategyInspectorTimeframeResponse(
                code=timeframe["code"],
                **_inspection_metadata(timeframe),
                label=timeframe["label"],
                available=bool(timeframe["available"]),
                signal_status=str(timeframe["signal_status"]),
                reason=timeframe.get("reason"),
                price=timeframe.get("price"),
                date=timeframe.get("date"),
                active_indicators=timeframe.get("active_indicators"),
                primary_score=timeframe.get("primary_score"),
                primary_score_label=str(timeframe["primary_score_label"]),
                secondary_score=timeframe.get("secondary_score"),
                secondary_score_label=str(timeframe["secondary_score_label"]),
                raw_score=timeframe.get("raw_score"),
                indicators=dict(timeframe.get("indicators", {})),
            )
            for timeframe in report["timeframes"]
        ],
    )


@app.get("/trades", response_model=list[TradeResponse], tags=["Trades"])
@limiter.limit("60/minute")
async def get_trades(
    request: Request,
    symbol: str | None = Query(None, description="Sembol filtresi"),
    status: str | None = Query(None, description="Durum filtresi (OPEN/CLOSED)"),
    limit: int = Query(50, ge=1, le=500, description="Maksimum kayıt sayısı"),
):
    """
    Trade listesini döndürür.

    Opsiyonel filtreler: symbol, status
    """
    from application.services.signal_trade_service import list_trades as list_trades_service

    trade_rows = await asyncio.to_thread(
        list_trades_service, symbol=symbol, status=status, limit=limit
    )
    return [TradeResponse(**row) for row in trade_rows]


@app.get("/trades/open-exposure", response_model=list[OpenTradeExposureResponse], tags=["Trades"])
@limiter.limit("60/minute")
async def get_open_trade_exposure(request: Request):
    """Open quantities and entry costs grouped by pricing symbol and currency."""
    from application.services.signal_trade_service import get_open_trade_exposure as exposure

    return await asyncio.to_thread(exposure)


@app.get("/trades/analytics", response_model=TradeAnalyticsResponse, tags=["Trades"])
@limiter.limit("60/minute")
async def get_trade_analytics(request: Request):
    """Realized trade analytics over the full closed history, grouped by quote currency."""
    from application.services.trade_analytics import get_trade_analytics as analytics

    return await asyncio.to_thread(analytics)


@app.get("/stats", response_model=StatsResponse, tags=["Statistics"])
@limiter.limit("60/minute")
async def get_stats(request: Request):
    """
    Saklanan trade kayıtlarının finansal özetini döndürür.
    """
    from application.services.signal_trade_service import get_trade_stats_summary

    stats = await asyncio.to_thread(get_trade_stats_summary)
    return StatsResponse(**stats)


@app.post(
    "/analyze/{symbol}",
    tags=["Analysis"],
    dependencies=[Depends(get_current_admin_user)],
    deprecated=True,
    responses={410: {"description": "Legacy Telegram analysis was removed"}},
)
@limiter.limit("2/minute")
async def analyze_symbol(
    request: Request,
    symbol: str,
    market_type: str = Query("BIST", description="Piyasa türü"),
):
    """Keep the retired URL explicit; website AI uses /market/analysis."""
    raise HTTPException(
        status_code=410,
        detail="Eski Telegram analiz yolu kaldırıldı. Site içindeki AI analizini kullanın.",
    )


# ==================== AI ANALYSIS ENDPOINTS ====================


@app.get("/analyses", response_model=list[AIAnalysisResponse], tags=["AI Analysis"])
@limiter.limit("30/minute")
async def get_analyses(
    request: Request,
    symbol: str | None = Query(None, description="Sembol filtresi"),
    market_type: str | None = Query(None, description="Piyasa türü (BIST/Kripto)"),
    limit: int = Query(50, ge=1, le=200, description="Maksimum kayıt sayısı"),
    manual_only: bool = Query(False, description="Yalnız sinyale bağlı olmayan analizler"),
):
    """
    AI Analiz listesini döndürür.

    Gemini AI tarafından üretilen tüm analizleri listeler.
    """
    from application.services.analysis_service import list_ai_analyses

    analyses = await asyncio.to_thread(
        list_ai_analyses,
        symbol=symbol,
        market_type=market_type,
        limit=limit,
        manual_only=manual_only,
    )
    return [_build_ai_analysis_response(a) for a in analyses]


@app.get("/analyses/{analysis_id}", response_model=AIAnalysisDetailResponse, tags=["AI Analysis"])
async def get_analysis(analysis_id: int):
    """Belirli bir AI analizini döndürür."""
    from application.services.analysis_service import get_ai_analysis_by_id

    analysis = await asyncio.to_thread(get_ai_analysis_by_id, analysis_id)
    if not analysis:
        raise HTTPException(status_code=404, detail="Analiz bulunamadı")
    return _build_archived_ai_analysis(analysis)


@app.get("/market/overview", response_model=MarketOverviewResponse, tags=["Market Data"])
@limiter.limit("5/minute")
async def get_market_overview(
    request: Request, source: str = Query("default", pattern="^(default|legacy)$")
):
    if source == "default":
        quotes = _fetch_binance_24h_metrics(["BTCUSDT"])
        quote = quotes.get("BTCUSDT", {})
        return {
            "bist": {"currentValue": None, "change": None, "history": [], "status": "unavailable"},
            "crypto": {
                "currentValue": quote.get("latest_price"),
                "change": quote.get("change_pct"),
                "history": market_gateway.stream.btc_history(),
                "observed_at": quote.get("observed_at"),
                "status": "live" if quote else "unavailable",
            },
        }

    """
    Piyasa genel bakış verilerini döndürür (BIST 100 ve Bitcoin).
    Son 24 saatlik mini grafik verisi içerir.
    """
    _require_legacy()
    global _market_overview_cache
    now = datetime.now()
    if _market_overview_cache and now - _market_overview_cache[0] <= _MARKET_OVERVIEW_CACHE_TTL:
        return _market_overview_cache[1]

    try:
        from application.services.market_data_service import build_market_overview_payload

        data = await build_market_overview_payload(provider=_get_market_data_provider())
        _market_overview_cache = (now, data)
        return data

    except Exception:
        logger.exception("Market overview error.")
        fallback = {
            "bist": {"currentValue": 0, "change": 0, "history": []},
            "crypto": {"currentValue": 0, "change": 0, "history": []},
        }
        _market_overview_cache = (now, fallback)
        return fallback


@app.get("/market/indices", response_model=list[MarketIndexResponse], tags=["Market Data"])
@limiter.limit("240/minute")
async def get_market_indices(
    request: Request,
    source: str = Query("default", pattern="^(default|legacy)$"),
    symbol: list[str] = Query(
        default=["^GSPC", "^NDX", "XU100.IS"],
        description="Global endeks sembolleri. Örnek: ?symbol=^GSPC&symbol=^NDX&symbol=XU100.IS",
    ),
):
    """
    Landing sayfası için global endeks özet verisi döndürür.
    """
    local = []
    if source == "default":
        from time import time as wall_time

        bist = [value for value in symbol if value.upper().endswith(".IS")]
        local = market_providers.bist_archive.quotes(bist, wall_time())
        found = {row["symbol"] for row in local}
        if market_providers.rights.allows(("yahoo",), "display"):
            local += market_providers.bist_cache.quotes([v for v in bist if v.upper() not in found])
        symbol = [value for value in symbol if not value.upper().endswith(".IS")]
        if not symbol:
            return local

    _require_legacy()
    try:
        from application.services.market_data_service import build_market_indices_payload

        return local + await build_market_indices_payload(
            symbols=symbol,
            market_index_cache=_market_index_cache,
            market_index_cache_ttl=_MARKET_INDEX_CACHE_TTL,
            market_index_canonical=_MARKET_INDEX_CANONICAL,
            market_index_fallbacks=_MARKET_INDEX_FALLBACKS,
            provider=_get_market_data_provider(),
        )

    except Exception:
        logger.exception("Market indices error.")
        return local


@app.get("/market/ticker", response_model=list[MarketTickerResponse], tags=["Market Data"])
@limiter.limit("20/minute")
async def get_market_ticker(
    request: Request, source: str = Query("default", pattern="^(default|legacy)$")
):
    """
    Header ticker için popüler sembol verilerini döndürür.
    """
    if source == "default":
        return []

    _require_legacy()
    global _market_ticker_cache
    now = datetime.now()
    if _market_ticker_cache and now - _market_ticker_cache[0] <= _MARKET_TICKER_CACHE_TTL:
        return _market_ticker_cache[1]

    try:
        from application.services.market_data_service import build_market_ticker_payload

        tickers = await build_market_ticker_payload(provider=_get_market_data_provider())
        _market_ticker_cache = (now, tickers)
        return tickers

    except Exception:
        logger.exception("Ticker error.")
        _market_ticker_cache = (now, [])
        return []


def _extract_close_series_from_download(download_df, ticker: str):
    """yfinance multi/single download sonucundan close serisini cikarir."""
    try:
        import pandas as pd
    except Exception:
        return None

    if download_df is None or getattr(download_df, "empty", True):
        return None

    close_series = None

    columns = getattr(download_df, "columns", None)
    if isinstance(columns, pd.MultiIndex):
        level0 = set(columns.get_level_values(0))
        level1 = set(columns.get_level_values(1))

        if ticker in level0:
            with suppress(Exception):
                ticker_df = download_df[ticker]
                if "Close" in ticker_df.columns:
                    close_series = ticker_df["Close"]
        elif ticker in level1:
            with suppress(Exception):
                close_series = download_df["Close"][ticker]
    else:
        if "Close" in download_df.columns:
            close_series = download_df["Close"]

    if close_series is None:
        return None
    close_series = close_series.dropna()
    if close_series.empty:
        return None
    return close_series


def _calculate_market_metric_payload(close_series):
    """Close serisinden latest/change/perf7/perf30 metriclerini hesaplar."""
    if close_series is None or len(close_series) == 0:
        return None

    latest = float(close_series.iloc[-1])
    previous = float(close_series.iloc[-2]) if len(close_series) > 1 else None
    latest_ts = close_series.index[-1]

    target_7 = latest_ts - timedelta(days=7)
    target_30 = latest_ts - timedelta(days=30)
    lookback_7 = close_series[close_series.index <= target_7]
    lookback_30 = close_series[close_series.index <= target_30]

    past_7 = float(lookback_7.iloc[-1]) if len(lookback_7) > 0 else None
    past_30 = float(lookback_30.iloc[-1]) if len(lookback_30) > 0 else None

    def pct(current: float | None, past: float | None) -> float | None:
        if current is None or past is None or past == 0:
            return None
        return ((current - past) / past) * 100.0

    return {
        "latest_price": latest,
        "change_pct": pct(latest, previous),
        "perf_7d": pct(latest, past_7),
        "perf_30d": pct(latest, past_30),
    }


def _normalize_binance_symbol(symbol: str) -> str:
    normalized = symbol.strip().upper()
    if normalized.endswith("-USD"):
        return normalized.replace("-USD", "USDT")
    return normalized


def _fetch_binance_24h_metrics(symbols: list[str]) -> dict[str, dict[str, float | None | str]]:
    return market_providers.crypto_quotes.metrics(
        [_normalize_binance_symbol(symbol) for symbol in symbols]
    )


def _get_market_data_provider():
    global _market_data_provider
    if _market_data_provider is None:
        from api.providers.market_data_provider import CallableMarketDataProvider

        _market_data_provider = CallableMarketDataProvider(
            history_fetcher=_fetch_history_with_fallback,
            yfinance_download_fetcher=_fetch_yfinance_download,
            binance_24h_metrics_fetcher=_fetch_binance_24h_metrics,
            binance_symbol_normalizer=_normalize_binance_symbol,
        )
    return _market_data_provider


@app.get(
    "/market/metrics",
    response_model=dict[str, MarketMetricsItemResponse],
    tags=["Market Data"],
)
@limiter.limit("30/minute")
async def get_market_metrics(
    request: Request,
    source: str = Query("default", pattern="^(default|legacy)$"),
    key: list[str] | None = Query(
        None,
        description="Market key listesi (ornek: BIST:THYAO, Kripto:BTCUSDT)",
    ),
):
    """
    Scanner icin toplu piyasa metrikleri dondurur.
    Tek cagriyla birden fazla sembolun latest/change/perf7/perf30 degerini verir.
    """
    if source == "default":
        if not key:
            return {}
        if len(key) > 50 or any(not value.startswith(("BIST:", "Kripto:")) for value in key):
            raise HTTPException(422, "Bir istekte en fazla 50 BIST/Kripto sembolü gerekir.")
        symbols = [value.removeprefix("Kripto:") for value in key if value.startswith("Kripto:")]
        if not symbols:
            return {}
        metrics = _fetch_binance_24h_metrics(symbols)
        return {f"Kripto:{symbol}": row for symbol, row in metrics.items()}

    _require_legacy()
    from application.services.market_data_service import build_market_metrics_payload

    return await build_market_metrics_payload(
        keys=key,
        extract_close_series_from_download=_extract_close_series_from_download,
        calculate_market_metric_payload=_calculate_market_metric_payload,
        provider=_get_market_data_provider(),
        logger=logger,
    )


def _select_manual_analysis_timeframes(
    report: dict, timeframe_code: str | None
) -> tuple[str, list[dict]]:
    normalized_timeframe = normalize_inspector_timeframe(timeframe_code)
    if normalized_timeframe is None:
        return "ALL", list(report["timeframes"])

    selected_timeframes = [
        timeframe for timeframe in report["timeframes"] if timeframe["code"] == normalized_timeframe
    ]
    if not selected_timeframes:
        raise StrategyInspectorError(f"Periyot bulunamadi: {normalized_timeframe}")
    return normalized_timeframe, selected_timeframes


def _derive_manual_signal_type(selected_timeframes: list[dict]) -> str:
    buy_count = sum(
        1 for timeframe in selected_timeframes if timeframe.get("signal_status") == "AL"
    )
    sell_count = sum(
        1 for timeframe in selected_timeframes if timeframe.get("signal_status") == "SAT"
    )

    if buy_count > sell_count:
        return "AL"
    if sell_count > buy_count:
        return "SAT"
    return "NOTR"


def _build_strategy_inspector_response(report: dict) -> StrategyInspectorResponse:
    return StrategyInspectorResponse(
        symbol=report["symbol"],
        market_type=report["market_type"],
        strategy=report["strategy"],
        indicator_order=list(report["indicator_order"]),
        indicator_labels=dict(report["indicator_labels"]),
        generated_at=report["generated_at"],
        timeframes=[
            StrategyInspectorTimeframeResponse(
                code=timeframe["code"],
                **_inspection_metadata(timeframe),
                label=timeframe["label"],
                available=bool(timeframe["available"]),
                signal_status=timeframe["signal_status"],
                reason=timeframe.get("reason"),
                price=timeframe.get("price"),
                date=timeframe.get("date"),
                active_indicators=timeframe.get("active_indicators"),
                primary_score=timeframe.get("primary_score"),
                primary_score_label=timeframe["primary_score_label"],
                secondary_score=timeframe.get("secondary_score"),
                secondary_score_label=timeframe["secondary_score_label"],
                raw_score=timeframe.get("raw_score"),
                indicators=dict(timeframe.get("indicators", {})),
            )
            for timeframe in report["timeframes"]
        ],
    )


@app.get(
    "/market/analysis",
    response_model=MarketAnalysisResponse,
    tags=["AI Analysis"],
    dependencies=[Depends(get_current_user)],
)
@app.get(
    "/api/market/analysis",
    response_model=MarketAnalysisResponse,
    tags=["AI Analysis"],
    dependencies=[Depends(get_current_user)],
)
@limiter.shared_limit("2/minute", scope="manual-ai-analysis")
def get_market_analysis(
    request: Request,
    market_type: str | None = Query(
        None,
        description="Piyasa tipi: BIST, Kripto veya AUTO",
    ),
    symbol: str = Query(..., description="Sembol"),
    strategy: str = Query("HUNTER", description="Strateji: COMBO veya HUNTER"),
    timeframe: str | None = Query(
        None,
        description="Periyot: 1D, 1W, 2W, 3W, 1M veya ALL",
    ),
):
    """
    Belirli bir sembol icin gercek teknik veriyle AI yorumu getirir.
    """
    try:
        from ai_analyst import analyze_with_gemini
        from ai_schema import AIResponseSchemaError, build_ai_error_payload, parse_ai_response

        report = inspect_strategy(symbol=symbol, strategy=strategy, market_type=market_type)
        resolved_timeframe, selected_timeframes = _select_manual_analysis_timeframes(
            report, timeframe
        )
        if (
            report["market_type"] == "BIST"
            and report["symbol"] in market_providers.bist_archive.records
        ):
            permitted = market_providers.bist_archive.permits("analysis")
        else:
            source = "yahoo" if report["market_type"] == "BIST" else "binance"
            permitted = market_providers.rights.allows((source,), "analysis")
        if not permitted:
            raise HTTPException(503, "Bu veri için harici analiz izni doğrulanmadı.")
        signal_type = _derive_manual_signal_type(selected_timeframes)
        technical_data = build_strategy_ai_payload(
            report=report,
            signal_type=signal_type,
            trigger_rule=[item["code"] for item in selected_timeframes],
            matched_timeframes=[item["code"] for item in selected_timeframes],
            scenario_name=f"MANUAL_{report['strategy']}_{resolved_timeframe}",
        )

        analysis_json = analyze_with_gemini(
            symbol=report["symbol"],
            scenario_name=f"MANUAL_{report['strategy']}_{resolved_timeframe}",
            signal_type=signal_type,
            technical_data=technical_data,
            market_type=report["market_type"],
            save_to_db=True,
        )

        try:
            analysis_data = parse_ai_response(analysis_json).model_dump(mode="json")
        except AIResponseSchemaError as exc:
            analysis_data = parse_ai_response(
                build_ai_error_payload(
                    error=str(exc),
                    error_code=exc.error_code,
                    provider="gemini",
                    model_name=None,
                    backend=None,
                    prompt_version=None,
                    summary="Veri islenemedi.",
                    explanation="AI yaniti formatlanamadi.",
                )
            ).model_dump(mode="json")

        return MarketAnalysisResponse(
            symbol=report["symbol"],
            market_type=report["market_type"],
            strategy=report["strategy"],
            timeframe=resolved_timeframe,
            score=analysis_data.get("sentiment_label", "NOTR"),
            summary=analysis_data.get("explanation", ""),
            structured_analysis=analysis_data,
            inspection=_build_strategy_inspector_response(
                {**report, "timeframes": selected_timeframes}
            ),
            updated_at=datetime.now(UTC).isoformat(),
        )

    except HTTPException:
        raise
    except StrategyInspectorError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as e:
        logger.error("Market analysis failed (%s)", type(e).__name__)
        raise HTTPException(status_code=500, detail="AI analizi tamamlanamadi.") from e


@app.get("/market/capabilities", tags=["Market Data"])
async def market_capabilities() -> dict[str, ProviderCapabilities]:
    return market_providers.capabilities()


def _require_legacy():
    if not market_providers.rights.allows(("yahoo",), "acquire", "display", "derive", "store"):
        raise HTTPException(503, "Bu kaynağın otomatik kullanım izni doğrulanmadı.")


def _inspection_metadata(row):
    return {
        key: row[key]
        for key in (
            "source",
            "data_version",
            "candle_end",
            "provider_time",
            "received_at",
            "forming",
            "warmup_reason",
        )
        if key in row
    }


@app.get(
    "/candles/{symbol}",
    response_model=CandlesResponse,
    response_model_exclude_unset=True,
    tags=["Market Data"],
)
@limiter.limit("180/minute")
async def get_candles(
    request: Request,
    symbol: str,
    source: str = Query("default", pattern="^(default|legacy)$"),
    market_type: str = Query("BIST", description="Piyasa türü (BIST/Kripto)"),
    timeframe: str = Query(
        "1d",
        description="Timeframe (15m, 30m, 1h, 2h, 4h, 8h, 12h, 1d, 2d, 3d, 4d, 5d, 6d, 1wk, 2wk, 3wk, 1mo, 2mo, 3mo)",
    ),
    limit: int = Query(500, ge=1, le=2000),
    data_version: Annotated[str | None, Query(max_length=128)] = None,
    before: Annotated[
        int | None,
        Query(
            gt=0, le=253402300799999, description="Exclusive UTC opening timestamp in milliseconds"
        ),
    ] = None,
):
    from application.services.market_observation import bist_times, bist_version, crypto_times

    if market_type == "BIST" and source == "default":
        from time import time as wall_time

        from infrastructure.providers.bist_archive import FAST_PERIODS, INTRADAY, PERIODS

        archive = market_providers.bist_archive
        adapter = market_providers.bist_history
        if adapter is None or timeframe not in adapter.capabilities.native_timeframes:
            from infrastructure.providers.bist_cached_history import DAILY_TIMEFRAMES

            if (
                timeframe in FAST_PERIODS
                and symbol.upper() in archive.intraday
                or symbol.upper() in archive.records
                and timeframe in PERIODS
            ):
                adapter = archive
            elif timeframe in DAILY_TIMEFRAMES.values():
                adapter = market_providers.bist_cache
            else:
                raise HTTPException(503, "BIST gün içi mum kaynağı yapılandırılmadı.")
        from application.services.bist_share_universe import share_universe

        symbol = symbol.upper()
        if symbol not in share_universe().symbols:
            raise HTTPException(422, "Sembol BIST kataloğunda bulunamadı.")
        if adapter is archive:
            allowed = archive.permits("scan")
        elif adapter is market_providers.bist_cache:
            allowed = market_providers.rights.allows(("yahoo",), "display", "derive")
        else:
            allowed = market_providers.rights.allows(
                (adapter.source.replace("_", ""),), "acquire", "display"
            )
        if not allowed:
            raise HTTPException(503, "BIST kaynak ve kullanım izni bekleniyor.")
        version = bist_version(archive, adapter, symbol, timeframe)
        if data_version and data_version != version:
            raise HTTPException(409, "Mum sürümü değişti. İlk sayfayı yenileyin.")
        try:
            rows = await adapter.candles(symbol, timeframe, limit, before)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        except MarketSourceError as error:
            raise HTTPException(503, str(error)) from error
        session = (
            archive.active(symbol, wall_time()) if adapter is archive and before is None else None
        )
        if version != bist_version(archive, adapter, symbol, timeframe):
            raise HTTPException(409, "Mum sürümü değişti. İlk sayfayı yenileyin.")
        if (
            session
            and timeframe in PERIODS
            and not (rows and rows[-1].get("end", rows[-1]["time"]) == session["date"])
        ):
            session = None
        metadata = (
            bist_times(
                rows,
                timeframe,
                archive.records.get(symbol, {}),
                archive.intraday.get(symbol, {}),
                session,
            )
            if adapter is archive
            else {}
        )
        return {
            **metadata,
            "data_version": version,
            "source": "bist_delayed"
            if session
            else (
                INTRADAY
                if timeframe in FAST_PERIODS
                else archive.records[symbol]["last_price"]["source"]
            )
            if adapter is archive
            else adapter.source,
            "entitlement": "DELAYED_15M" if session else "EOD",
            "session_end": session["end"] if session else None,
            "forming": bool(rows and rows[-1].get("forming")) if adapter is archive else False,
            "incomplete_count": sum(bool(row.get("incomplete")) for row in rows)
            if adapter is archive
            else 0,
            "last_session": rows[-1].get("end", rows[-1]["time"])
            if adapter is archive and rows and timeframe in PERIODS
            else None,
            "csv_through": archive.records.get(symbol, {}).get("csv_through")
            if adapter is archive and timeframe in PERIODS
            else None,
            "symbol": symbol,
            "timeframe": timeframe,
            "market_type": market_type,
            "count": len(rows),
            "candles": rows,
        }

    from application.services.market_data_service import build_candles_payload

    if market_type == "BIST":
        _require_legacy()
    payload = await build_candles_payload(
        symbol=symbol,
        market_type=market_type,
        timeframe=timeframe,
        limit=limit,
        provider=_get_market_data_provider(),
        before=before,
        logger=logger,
    )
    if payload.get("source") == "binance":
        from api.snapshot_pages import session_key
        from application.services.market_observation import rest_history_versions

        payload.update(crypto_times(payload, datetime.now(UTC)))
        version = rest_history_versions.observe(
            session_key(request), payload, before, limit, data_version
        )
        if data_version and not version:
            raise HTTPException(409, "Kripto mum sürümü değişti. İlk sayfayı yenileyin.")
        payload["data_version"] = version
    return payload


# ==================== STARTUP/SHUTDOWN ====================


def _run_startup_sequence() -> None:
    """Uygulama baslangicinda gerekli senkron hazirligi yapar."""
    from db_session import init_db
    from infrastructure.persistence.ops_repository import reconcile_active_orders_on_startup

    _RUNTIME_STATE["db_ready"] = False
    try:
        init_db()
        reconcile_summary = reconcile_active_orders_on_startup()
        logger.info(
            "Startup order reconcile completed | checked=%s stale=%s unknown=%s exchange_sync=%s exchange_errors=%s",
            reconcile_summary.get("checked", 0),
            reconcile_summary.get("marked_stale", 0),
            reconcile_summary.get("marked_unknown", 0),
            reconcile_summary.get("exchange_sync_attempted", False),
            reconcile_summary.get("exchange_errors", 0),
        )
        _RUNTIME_STATE["db_ready"] = True
        logger.info("Startup DB initialization completed.")
    except Exception:
        logger.exception("Startup DB initialization failed.")
        raise


async def _start_realtime_services() -> None:
    """Real-time servislerini baslatir."""
    await runtime_start_realtime_services(runtime_state=_RUNTIME_STATE, logger=logger)


async def _stop_realtime_services() -> None:
    """Real-time servislerini kapatir."""
    await runtime_stop_realtime_services(runtime_state=_RUNTIME_STATE, logger=logger)
