"""Private whole-market scan of the current shared snapshots."""

import asyncio
from time import time

from fastapi import APIRouter, Depends, HTTPException, Request

from api.auth import User, get_current_admin_user
from api.rate_limit import limiter
from api.snapshot_pages import scan_sources, scanner_pages, scope_key, session_key
from application.services.advanced_alarm_market_data import read_screener_inputs
from application.services.bist_share_universe import share_universe
from application.services.market_screener import ScreenerQuery, ScreenerResult, scan_market
from infrastructure.binance_market_gateway import BinanceUnavailable, market_gateway

router = APIRouter(prefix="/market", tags=["Private market data"])


def _pages(result):
    common = result.model_dump(exclude={"rows"})
    for page in range(1, result.pages + 1):
        start = (page - 1) * result.limit
        yield {
            **common,
            "page": page,
            "rows": [row.model_dump() for row in result.rows[start : start + result.limit]],
        }


@router.post("/screener", response_model=ScreenerResult)
@limiter.limit("30/minute")
async def market_screener(
    request: Request, payload: ScreenerQuery, user: User = Depends(get_current_admin_user)
) -> ScreenerResult:
    sources = scan_sources(request, payload)
    session, scope = session_key(request), scope_key(user, payload, sources)
    if payload.snapshot_id:
        data = scanner_pages.read(session, scope, payload.snapshot_id, payload.page - 1)
        return ScreenerResult.model_validate(data)
    if payload.market == "Kripto":
        try:
            catalog = await market_gateway.symbol_catalog()
        except BinanceUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        universe = catalog["symbols"]
        tickers = market_gateway.stream.screener_tickers(universe)
    else:
        universe = (await asyncio.to_thread(share_universe)).symbols
        tickers = {}
    archive = getattr(request.app.state, "bist_archive", None) if "archive" in sources else None
    generation = getattr(archive, "generation", None)
    display = getattr(request.app.state, "crypto_tracker_display", None)
    result = await asyncio.to_thread(
        scan_market,
        payload,
        universe,
        tickers,
        read_screener_inputs,
        time(),
        archive=archive,
        crypto_display=display.snapshot() if hasattr(display, "snapshot") else display,
        all_rows=True,
    )
    if (
        getattr(archive, "generation", None) != generation
        or scan_sources(request, payload) != sources
    ):
        raise HTTPException(409, "Veri hazırlanırken kesit değişti. İlk sayfayı yenileyin.")
    key = await asyncio.to_thread(scanner_pages.put, session, scope, _pages(result))
    return ScreenerResult.model_validate(scanner_pages.read(session, scope, key, payload.page - 1))
