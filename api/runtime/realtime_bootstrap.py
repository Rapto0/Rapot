from __future__ import annotations

from typing import Any

from api.realtime import (
    broadcast_kline,
    broadcast_ticker,
    broadcast_trade,
)
from infrastructure.binance_market_gateway import market_gateway
from infrastructure.providers.market_registry import market_providers

_provider: Any = None
_status_state: dict[str, Any] = {}


def get_realtime_status() -> dict[str, Any]:
    """Safe operational state; no SQL, provider response bodies or credentials."""
    socket = getattr(_provider, "_ws", None)
    return {
        "providers": {
            "started": bool(_status_state.get("market_realtime_ready")),
            "binance_connected": bool(socket is not None and not socket.closed),
            "bist_running": False,
            "bist_source": "unavailable",
            "startup_failed": bool(_status_state.get("market_realtime_error")),
        },
    }


async def _on_kline(data: dict[str, Any]) -> None:
    await broadcast_kline(data["symbol"], data["interval"], data)


async def _on_trade(data: dict[str, Any]) -> None:
    await broadcast_trade(data["symbol"], data)


def _update_readiness(runtime_state: dict[str, Any]) -> None:
    runtime_state["realtime_ready"] = bool(runtime_state.get("market_realtime_ready"))
    runtime_state["realtime_error"] = runtime_state.get("market_realtime_error")


async def start_realtime_services(*, runtime_state: dict[str, Any], logger: Any) -> None:
    """Start only market streams; retired signal history is never polled."""
    global _provider, _status_state
    if _provider is not None:
        return
    _status_state = runtime_state
    runtime_state.update(
        realtime_ready=False,
        realtime_error=None,
        market_realtime_ready=False,
        market_realtime_error=None,
    )

    errors = []
    try:
        from websocket_manager import ws_manager

        _provider = ws_manager
        ws_manager.on("ticker", broadcast_ticker)
        ws_manager.on("kline", _on_kline)
        ws_manager.on("trade", _on_trade)
        await ws_manager.start()
    except Exception as exc:
        errors.append(f"{type(exc).__name__}: {exc}")
        logger.exception("Market realtime setup failed.")
        await stop_realtime_services(runtime_state=runtime_state, logger=logger)
    except BaseException:
        await stop_realtime_services(runtime_state=runtime_state, logger=logger)
        raise
    runtime_state["market_realtime_ready"] = not errors
    runtime_state["market_realtime_error"] = "; ".join(errors) or None
    _update_readiness(runtime_state)
    logger.info("Market realtime providers ready=%s", not errors)


async def stop_realtime_services(*, runtime_state: dict[str, Any], logger: Any) -> None:
    """Stop every owned task and remove exactly the callbacks registered here."""
    global _provider
    runtime_state["market_realtime_ready"] = False
    try:
        if _provider is not None:
            _provider.off("ticker", broadcast_ticker)
            _provider.off("kline", _on_kline)
            _provider.off("trade", _on_trade)
            try:
                await _provider.stop()
            except Exception:
                logger.exception("Error stopping Binance realtime provider.")
    finally:
        await market_gateway.close()
        await market_providers.close()
        _provider = None
        runtime_state["realtime_ready"] = False
    logger.info("Real-time services stopped")
