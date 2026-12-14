"""
Real-time Data API - WebSocket & SSE Endpoints
Provides real-time market data streams to frontend clients.
"""

import asyncio
import json
from collections import defaultdict
from contextlib import suppress
from datetime import datetime
from queue import Empty

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from api.private_data_access import (
    PRIVATE_CACHE,
    AccessGrant,
    authenticate_websocket,
    receive_private,
    require_admin_request,
)
from application.services import alarm_notifications
from logger import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/realtime", tags=["Real-time Data"])


class ConnectionManager:
    """Manages WebSocket connections and broadcasts."""

    def __init__(self, *, send_timeout: float = 2.0, sse_queue_size: int = 100):
        self._active_connections: dict[str, list[WebSocket]] = defaultdict(list)
        self._sse_queues: dict[str, list[asyncio.Queue]] = defaultdict(list)
        self._send_locks: dict[WebSocket, asyncio.Lock] = {}
        self._grants: dict[WebSocket, AccessGrant] = {}
        self._send_timeout = send_timeout
        self._sse_queue_size = sse_queue_size

    async def connect(
        self, websocket: WebSocket, channel: str = "default", *, grant: AccessGrant | None = None
    ):
        """Accept and register a WebSocket connection."""
        if grant is None:
            await websocket.accept()
        else:
            grant.check()
            self._grants[websocket] = grant
        self._active_connections[channel].append(websocket)
        self._send_locks.setdefault(websocket, asyncio.Lock())
        logger.info(f"Client connected to channel: {channel}")

    def join(self, websocket, channel):
        if websocket not in self._active_connections[channel]:
            self._active_connections[channel].append(websocket)

    def leave(self, websocket, channel):
        connections = self._active_connections.get(channel, [])
        if websocket in connections:
            connections.remove(websocket)
        if not connections:
            self._active_connections.pop(channel, None)

    def disconnect(self, websocket: WebSocket, channel: str = "default"):
        """Remove a WebSocket connection."""
        if websocket in self._active_connections[channel]:
            self._active_connections[channel].remove(websocket)
            logger.info(f"Client disconnected from channel: {channel}")
        if not any(websocket in members for members in self._active_connections.values()):
            self._send_locks.pop(websocket, None)
            self._grants.pop(websocket, None)

    async def _send_text(self, websocket: WebSocket, data: str) -> None:
        lock = self._send_locks.setdefault(websocket, asyncio.Lock())
        async with lock:
            grant = self._grants.get(websocket)
            if grant is not None:
                try:
                    grant.check()
                except HTTPException as error:
                    await websocket.close(code=4403 if error.status_code == 403 else 4401)
                    raise
            await websocket.send_text(data)

    async def send_json(self, websocket: WebSocket, message: dict) -> None:
        await asyncio.wait_for(
            self._send_text(websocket, json.dumps(message)), timeout=self._send_timeout
        )

    async def broadcast(self, message: dict, channel: str = "default", *, sse_only=False):
        """Broadcast message to all connections in a channel."""
        data = json.dumps(message)

        async def send_one(connection: WebSocket) -> None:
            try:
                await asyncio.wait_for(
                    self._send_text(connection, data), timeout=self._send_timeout
                )
            except Exception as exc:
                logger.warning(
                    "Realtime send failed on channel %s (%s): %s",
                    channel,
                    type(exc).__name__,
                    exc,
                )
                self.disconnect(connection, channel)
                with suppress(Exception):
                    await asyncio.wait_for(connection.close(code=1013), self._send_timeout)

        # Snapshot membership before awaiting; a slow socket cannot delay the
        # first send to healthy clients or mutate the list being iterated.
        if not sse_only:
            await asyncio.gather(
                *(send_one(connection) for connection in tuple(self._active_connections[channel]))
            )

        # SSE broadcast
        for queue in tuple(self._sse_queues[channel]):
            if queue.full():
                queue.get_nowait()
            queue.put_nowait(message)

    def create_sse_queue(self, channel: str = "default") -> asyncio.Queue:
        """Create a queue for SSE client."""
        queue = asyncio.Queue(maxsize=self._sse_queue_size)
        self._sse_queues[channel].append(queue)
        return queue

    def remove_sse_queue(self, queue: asyncio.Queue, channel: str = "default"):
        """Remove an SSE queue."""
        if queue in self._sse_queues[channel]:
            self._sse_queues[channel].remove(queue)

    @property
    def total_connections(self) -> int:
        """Total number of active connections."""
        return sum(len(conns) for conns in self._active_connections.values())


# Global connection manager
manager = ConnectionManager()


# ==================== WebSocket Endpoints ====================


class TickerSubscriptions:
    """Keep one latest quote per selected symbol until the next client flush."""

    def __init__(self):
        self.members: dict[str, set] = defaultdict(set)
        self.pending: dict[WebSocket, dict[str, dict]] = {}

    def select(self, socket, previous, desired):
        pending = self.pending.setdefault(socket, {})
        for symbol in previous - desired:
            self.members[symbol].discard(socket)
            if not self.members[symbol]:
                del self.members[symbol]
            pending.pop(symbol, None)
        for symbol in desired - previous:
            self.members[symbol].add(socket)
        return desired

    def publish(self, quote):
        symbol = quote["symbol"]
        for socket in self.members.get(symbol, ()):
            self.pending[socket][symbol] = quote

    async def flush(self, socket, alarms):
        while True:
            await asyncio.sleep(0.25)
            if alarms:
                for _ in range(16):
                    try:
                        event = alarms[0].get_nowait()
                    except Empty:
                        break
                    await manager.send_json(socket, {"type": "alarm_triggered", "data": event})
            pending = self.pending[socket]
            if pending:
                rows = list(pending.values())
                pending.clear()
                await manager.send_json(socket, {"type": "ticker_delta", "data": rows})


ticker_subscriptions = TickerSubscriptions()


@router.websocket("/ws/ticker")
async def websocket_ticker(websocket: WebSocket):
    from websocket_manager import normalize_kline_interval, normalize_stream_symbol, ws_manager

    grant = await authenticate_websocket(websocket)
    if grant is None:
        return
    await manager.connect(websocket, "ticker", grant=grant)
    selected = set()
    legacy_streams = set()
    chart = None
    alarms = []
    ticker_subscriptions.select(websocket, set(), set())

    async def receive():
        nonlocal selected, chart
        await manager.send_json(websocket, {"type": "init", "crypto": {}, "bist": []})
        while True:
            try:
                raw = await receive_private(websocket, grant)
            except TimeoutError:
                await manager.send_json(websocket, {"type": "heartbeat"})
                continue
            if len(raw) > 40_000:
                raise ValueError("Abonelik isteği fazla büyük.")
            message = json.loads(raw)
            if not isinstance(message, dict):
                raise ValueError("Geçersiz abonelik.")
            action = message.get("action")
            if action == "subscribe_tickers":
                values = message.get("symbols")
                if not isinstance(values, list) or len(values) > 1024:
                    raise ValueError("Geçersiz sembol listesi.")
                desired = {normalize_stream_symbol(symbol) for symbol in values}
                added = desired - selected
                selected = ticker_subscriptions.select(websocket, selected, desired)
                await manager.send_json(websocket, {"id": message.get("id"), "result": None})
                for symbol in added:
                    quote = ws_manager.get_ticker(symbol)
                    if quote:
                        ticker_subscriptions.pending[websocket][symbol] = quote
            elif action == "subscribe_alarms":
                if not alarms:
                    alarms.append(alarm_notifications.subscribe(grant.username))
                await manager.send_json(websocket, {"id": message.get("id"), "result": None})
            elif action == "subscribe_kline":
                target = None
                if message.get("symbol") is not None:
                    target = (
                        normalize_stream_symbol(message["symbol"]),
                        normalize_kline_interval(message.get("interval", "1m")),
                    )
                if chart != target:
                    if chart:
                        manager.leave(websocket, f"kline_{chart[0]}_{chart[1]}")
                        await ws_manager.unsubscribe_kline(*chart)
                        chart = None
                    if target:
                        try:
                            await ws_manager.subscribe_kline(*target)
                        except ValueError:
                            await manager.send_json(
                                websocket, {"id": message.get("id"), "error": "kline_capacity"}
                            )
                            continue
                        chart = target
                        manager.join(websocket, f"kline_{chart[0]}_{chart[1]}")
                await manager.send_json(websocket, {"id": message.get("id"), "result": None})
            elif action == "subscribe" and message.get("type", "ticker") == "ticker":
                symbol = normalize_stream_symbol(message.get("symbol"))
                if symbol not in legacy_streams:
                    if len(legacy_streams) >= 50:
                        raise ValueError("Abonelik sınırına ulaşıldı.")
                    await ws_manager.subscribe_ticker(symbol)
                    legacy_streams.add(symbol)
                    selected = ticker_subscriptions.select(websocket, selected, selected | {symbol})
                await manager.send_json(websocket, {"type": "subscribed", "symbol": symbol})
            else:
                raise ValueError("Geçersiz abonelik işlemi.")

    tasks = [
        asyncio.create_task(receive()),
        asyncio.create_task(ticker_subscriptions.flush(websocket, alarms)),
    ]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    except WebSocketDisconnect:
        pass
    except Exception:
        with suppress(Exception):
            await websocket.close(code=1008)
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        ticker_subscriptions.select(websocket, selected, set())
        ticker_subscriptions.pending.pop(websocket, None)
        if alarms:
            alarm_notifications.unsubscribe(grant.username, alarms[0])
        if chart:
            manager.leave(websocket, f"kline_{chart[0]}_{chart[1]}")
            with suppress(Exception):
                await ws_manager.unsubscribe_kline(*chart)
        manager.disconnect(websocket, "ticker")
        for symbol in legacy_streams:
            with suppress(Exception):
                await ws_manager.unsubscribe_ticker(symbol)


@router.websocket("/ws/kline/{symbol}")
async def websocket_kline(websocket: WebSocket, symbol: str, interval: str = "1m"):
    """
    WebSocket endpoint for real-time kline/candlestick data.
    """
    grant = await authenticate_websocket(websocket)
    if grant is None:
        return
    from websocket_manager import normalize_kline_interval, normalize_stream_symbol, ws_manager

    try:
        symbol = normalize_stream_symbol(symbol)
        interval = normalize_kline_interval(interval)
    except ValueError:
        await websocket.close(code=1008)
        return
    channel = f"kline_{symbol}_{interval}"
    await manager.connect(websocket, channel, grant=grant)
    subscribed = False

    try:
        # Subscribe to kline stream
        await ws_manager.subscribe_kline(symbol, interval)
        subscribed = True

        # Keep connection alive
        while True:
            try:
                await receive_private(websocket, grant)
            except TimeoutError:
                await manager.send_json(websocket, {"type": "heartbeat"})

    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("Kline WebSocket error on /realtime/ws/kline/%s.", symbol)
    finally:
        manager.disconnect(websocket, channel)
        if subscribed:
            with suppress(Exception):
                await ws_manager.unsubscribe_kline(symbol, interval)


@router.websocket("/ws/trades/{symbol}")
async def websocket_trades(websocket: WebSocket, symbol: str):
    """
    WebSocket endpoint for real-time trade stream.
    """
    grant = await authenticate_websocket(websocket)
    if grant is None:
        return
    from websocket_manager import normalize_stream_symbol, ws_manager

    try:
        symbol = normalize_stream_symbol(symbol)
    except ValueError:
        await websocket.close(code=1008)
        return
    channel = f"trades_{symbol}"
    await manager.connect(websocket, channel, grant=grant)
    subscribed = False

    try:
        # Subscribe to trade stream
        await ws_manager.subscribe_agg_trade(symbol)
        subscribed = True

        while True:
            try:
                await receive_private(websocket, grant)
            except TimeoutError:
                await manager.send_json(websocket, {"type": "heartbeat"})

    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("Trades WebSocket error on /realtime/ws/trades/%s.", symbol)
    finally:
        manager.disconnect(websocket, channel)
        if subscribed:
            with suppress(Exception):
                await ws_manager.unsubscribe_agg_trade(symbol)


@router.websocket("/ws/signals")
async def websocket_signals(websocket: WebSocket):
    """Authenticate the retired address, then close without subscribing."""
    grant = await authenticate_websocket(websocket)
    if grant is not None:
        await websocket.close(code=4410, reason="Eski sinyal akışı kaldırıldı.")


# ==================== SSE Endpoints ====================


async def event_generator(queue: asyncio.Queue, channel: str, grant: AccessGrant | None = None):
    """Generate SSE events from queue."""
    try:
        while True:
            try:
                if grant is not None:
                    grant.check()
                timeout = min(30, grant.remaining()) if grant is not None else 30
                data = await asyncio.wait_for(queue.get(), timeout=timeout)
                if grant is not None:
                    grant.check()
                yield f"data: {json.dumps(data)}\n\n"
            except TimeoutError:
                if grant is not None:
                    grant.check()
                # Send heartbeat
                yield f"data: {json.dumps({'type': 'heartbeat'})}\n\n"
    except (asyncio.CancelledError, HTTPException):
        pass
    finally:
        manager.remove_sse_queue(queue, channel)


@router.get("/sse/ticker")
async def sse_ticker(grant: AccessGrant = Depends(require_admin_request)):
    """
    Server-Sent Events endpoint for ticker data.
    Alternative to WebSocket for simpler clients.
    """
    queue = manager.create_sse_queue("ticker")

    return StreamingResponse(
        event_generator(queue, "ticker", grant),
        media_type="text/event-stream",
        headers={
            "Cache-Control": PRIVATE_CACHE,
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/sse/signals", include_in_schema=False)
async def sse_signals(grant: AccessGrant = Depends(require_admin_request)):
    """The retired stream never allocates a queue or queries historical data."""
    raise HTTPException(status_code=410, detail="Eski sinyal akışı kaldırıldı.")


# ==================== Data Broadcasting Functions ====================


async def broadcast_ticker(data: dict):
    """The all-market SSE route is opt-in. WS clients select individual symbols."""
    ticker_subscriptions.publish(data)
    if not manager._sse_queues.get("ticker"):
        return
    await manager.broadcast(
        {
            "type": "ticker",
            "data": data,
            "timestamp": datetime.now().isoformat(),
        },
        "ticker",
        sse_only=True,
    )


async def broadcast_kline(symbol: str, interval: str, data: dict):
    """Broadcast kline update to subscribers."""
    symbol = symbol.strip().upper()
    channel = f"kline_{symbol}_{interval}"
    await manager.broadcast(
        {
            "type": "kline",
            "data": {**data, "symbol": symbol},
            "timestamp": datetime.now().isoformat(),
        },
        channel,
    )


async def broadcast_trade(symbol: str, data: dict):
    """Broadcast trade to subscribers."""
    symbol = symbol.strip().upper()
    channel = f"trades_{symbol}"
    await manager.broadcast(
        {
            "type": "trade",
            "data": {**data, "symbol": symbol},
            "timestamp": datetime.now().isoformat(),
        },
        channel,
    )


# ==================== Status Endpoint ====================


@router.get("/status")
async def realtime_status():
    """Get real-time service status."""
    from api.runtime.realtime_bootstrap import get_realtime_status

    return {
        "connections": manager.total_connections,
        "channels": {channel: len(conns) for channel, conns in manager._active_connections.items()},
        "timestamp": datetime.now().isoformat(),
        **get_realtime_status(),
    }
