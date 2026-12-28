"""Private whole-market scan of the current shared snapshots."""

import asyncio
from time import time

from fastapi import APIRouter, Depends, HTTPException, Request

from api.auth import get_current_admin_user
from api.rate_limit import limiter
from application.services.advanced_alarm_market_data import read_screener_inputs
from application.services.bist_share_universe import share_universe
from application.services.market_screener import ScreenerQuery, ScreenerResult, scan_market
from infrastructure.binance_market_gateway import BinanceUnavailable, market_gateway

router = APIRouter(prefix="/market", tags=["Private market data"])


@router.post(
    "/screener", response_model=ScreenerResult, dependencies=[Depends(get_current_admin_user)]
)
@limiter.limit("30/minute")
async def market_screener(request: Request, payload: ScreenerQuery) -> ScreenerResult:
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
    return await asyncio.to_thread(
        scan_market,
        payload,
        universe,
        tickers,
        read_screener_inputs,
        time(),
        archive=getattr(request.app.state, "bist_archive", None),
        crypto_display=getattr(request.app.state, "crypto_tracker_display", None),
    )
