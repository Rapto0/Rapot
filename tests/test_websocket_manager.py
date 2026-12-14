from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

import websocket_manager
from websocket_manager import SUBSCRIPTION_BATCH_SIZE, BinanceWebSocketManager


@pytest.mark.asyncio
async def test_page_overlap_skips_subscribing_when_the_shared_socket_has_no_room(monkeypatch):
    manager = BinanceWebSocketManager()
    monkeypatch.setattr(websocket_manager, "MAX_STREAM_SUBSCRIPTIONS", 1)
    await manager.subscribe_kline("BTCUSDT", "1d")
    selected = (("ETHUSDT", "1d"),)
    assert not await manager.subscribe_kline_group(selected, skip_if_full=True)
    assert manager._subscription_counts == {"btcusdt@kline_1d": 1}
    await manager.unsubscribe_kline("BTCUSDT", "1d")
    assert await manager.subscribe_kline_group(selected, skip_if_full=True)
    assert manager._subscription_counts == {"ethusdt@kline_1d": 1}


@pytest.mark.asyncio
async def test_kline_groups_share_existing_chart_references_and_one_control_message(monkeypatch):
    manager = BinanceWebSocketManager()
    calls = []

    async def send(method, streams):
        if streams:
            calls.append((method, streams))

    monkeypatch.setattr(manager, "_send_subscription", send)
    await manager.subscribe_kline("BTCUSDT", "1d")
    items = (("BTCUSDT", "1d"), ("ETHUSDT", "1d"), ("ETHUSDT", "1h"))
    await manager.subscribe_kline_group(items)
    await manager.unsubscribe_kline_group(items)
    assert "btcusdt@kline_1d" in manager._subscriptions
    await manager.unsubscribe_kline("BTCUSDT", "1d")
    assert calls == [
        ("SUBSCRIBE", ("btcusdt@kline_1d",)),
        ("SUBSCRIBE", ("ethusdt@kline_1d", "ethusdt@kline_1h")),
        ("UNSUBSCRIBE", ("ethusdt@kline_1d", "ethusdt@kline_1h")),
        ("UNSUBSCRIBE", ("btcusdt@kline_1d",)),
    ]


@pytest.mark.asyncio
async def test_reconnect_replays_long_desired_set_in_bounded_messages(monkeypatch):
    manager = BinanceWebSocketManager()
    for index in range(2 * SUBSCRIPTION_BATCH_SIZE + 1):
        await manager.subscribe_kline(f"PAIR{index}USDT", "1d")
    socket = SimpleNamespace(closed=False, send_json=AsyncMock())
    connect = AsyncMock(return_value=socket)
    manager._session = SimpleNamespace(ws_connect=connect)
    monkeypatch.setattr(manager, "_control_sleep", AsyncMock())

    await manager._connect()
    assert connect.await_args.args[0].endswith("?streams=!miniTicker@arr")
    messages = [call.args[0] for call in socket.send_json.await_args_list]
    assert [len(message["params"]) for message in messages] == [
        SUBSCRIPTION_BATCH_SIZE,
        SUBSCRIPTION_BATCH_SIZE,
        1,
    ]
    assert {stream for message in messages for stream in message["params"]} == (
        manager._subscriptions - {"!miniTicker@arr"}
    )
    for message in messages:
        await manager._handle_message({"result": None, "id": message["id"]})
    assert manager._pending_controls == {}


@pytest.mark.asyncio
async def test_listen_skips_when_websocket_is_not_connected():
    manager = BinanceWebSocketManager()

    await manager._listen()

    assert manager._ws is None


@pytest.mark.asyncio
async def test_handle_message_processes_mini_ticker_array_payload():
    manager = BinanceWebSocketManager()
    events: list[tuple[str, dict]] = []

    async def fake_notify(event: str, data: dict):
        events.append((event, data))

    manager._notify = fake_notify  # type: ignore[method-assign]

    await manager._handle_message(
        {
            "stream": "!miniTicker@arr",
            "data": [
                {"s": "BTCUSDT", "c": "100", "h": "110", "l": "90", "v": "10", "q": "1000"},
                {"s": "ETHUSDT", "c": "200", "h": "210", "l": "190", "v": "20", "q": "2000"},
            ],
        }
    )

    assert [event for event, _ in events] == ["ticker", "ticker"]
    assert events[0][1]["symbol"] == "BTCUSDT"
    assert events[1][1]["symbol"] == "ETHUSDT"


@pytest.mark.asyncio
async def test_handle_message_ignores_unexpected_payload_types():
    manager = BinanceWebSocketManager()
    events: list[tuple[str, dict]] = []

    async def fake_notify(event: str, data: dict):
        events.append((event, data))

    manager._notify = fake_notify  # type: ignore[method-assign]

    await manager._handle_message({"stream": "!miniTicker@arr", "data": ["bad-payload", 123]})

    assert events == []


def test_mini_ticker_uses_rolling_day_open_on_first_and_successive_packets():
    manager = BinanceWebSocketManager()
    first = manager._parse_mini_ticker({"s": "BTCUSDT", "c": "110", "o": "100"})
    second = manager._parse_mini_ticker({"s": "BTCUSDT", "c": "120", "o": "100"})
    shifted = manager._parse_mini_ticker({"s": "BTCUSDT", "c": "90", "o": "120"})
    assert (first.price_change, first.price_change_percent) == (10, 10)
    assert (second.price_change, second.price_change_percent) == (20, 20)
    assert (shifted.price_change, shifted.price_change_percent) == (-30, -25)
    unchanged = manager._parse_mini_ticker({"s": "BTCUSDT", "c": "90", "o": "90"})
    assert unchanged.price_change == unchanged.price_change_percent == 0


@pytest.mark.parametrize("opening", [None, "0", "-1", "bad", "nan", "inf", True])
def test_mini_ticker_unknown_day_open_preserves_price_but_not_invented_return(opening):
    manager = BinanceWebSocketManager()
    ticker = manager._parse_mini_ticker({"s": "BTCUSDT", "c": "110", "o": opening}).to_dict()
    assert ticker["price"] == 110
    assert ticker["priceChange"] is ticker["priceChangePercent"] is None
    missing = manager._parse_mini_ticker({"s": "BTCUSDT", "c": "110"}).to_dict()
    assert missing["priceChange"] is missing["priceChangePercent"] is None


@pytest.mark.parametrize("closing", ["0", "-1", "nan", "inf", True])
def test_invalid_mini_ticker_price_never_enters_cache(closing):
    manager = BinanceWebSocketManager()
    with pytest.raises(ValueError):
        manager._parse_mini_ticker({"s": "BTCUSDT", "c": closing, "o": "100"})
