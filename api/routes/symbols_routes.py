import asyncio

from fastapi import APIRouter, HTTPException, Request

from api.rate_limit import limiter
from infrastructure.binance_market_gateway import BinanceUnavailable, market_gateway

router = APIRouter(tags=["Symbols"])


@router.get("/symbols/bist")
@limiter.limit("60/minute")
async def get_bist_symbols(request: Request):
    from data_loader import bist_symbols_status, get_all_bist_symbols

    symbols = await asyncio.to_thread(get_all_bist_symbols)
    return {"count": len(symbols), "symbols": symbols, "meta": bist_symbols_status()}


@router.get("/symbols/crypto")
@limiter.limit("60/minute")
async def get_crypto_symbols(request: Request):
    try:
        return await market_gateway.symbol_catalog()
    except BinanceUnavailable as error:
        raise HTTPException(503, str(error)) from error
