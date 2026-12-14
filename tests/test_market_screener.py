from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

import api.main as api_main
from api.routes import screener_routes
from application.services import advanced_alarm_market_data as market_data
from application.services.advanced_alarm_series import Point, Series
from application.services.custom_indicator_data import CustomIndicatorData
from websocket_manager import BinanceWebSocketManager

NOW = 1_797_000_000.0


def metric(field, period=None):
    return {"field": field, "period": period}


def test_bist_scans_the_reviewed_universe_and_hides_private_results(authenticated_api_client):
    request = {"market": "BIST", "page": 2, "limit": 25, "descending": False}
    assert TestClient(api_main.app).post("/market/screener", json=request).status_code == 401
    response = authenticated_api_client.post("/market/screener", json=request)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "private, no-store"
    result = response.json()
    assert (result["universe"], result["matched"], result["pages"]) == (631, 631, 26)
    assert result["page"] == 2
    assert len(result["rows"]) == 25
    assert result["coverage"] == {"price": 0, "change_pct": 0, "volume_24h": 0}
    assert all(row["values"] == {} for row in result["rows"])


def test_crypto_filters_before_paging_and_excludes_missing_or_stale_data(
    authenticated_api_client, monkeypatch
):
    universe = [f"TOKEN{i:02}USDT" for i in range(60)]
    ticks = {symbol: (NOW - 3, i + 1, 2.0, 1000.0) for i, symbol in enumerate(universe)}
    ticks[universe[-1]] = (NOW - 91, 500, 90, 500)
    ticks[universe[-2]] = (NOW - 1, 499, 90, None)
    ticks[universe[-3]] = (NOW - 1, 498, 90, 0)
    ticks["NOTLISTEDUSDT"] = (NOW - 1, 500, 90, 500)
    stream = SimpleNamespace(screener_tickers=Mock(return_value=ticks))
    gateway = SimpleNamespace(
        symbol_catalog=AsyncMock(return_value={"symbols": universe}), stream=stream
    )
    read = Mock(return_value=({}, {}, None))
    monkeypatch.setattr(screener_routes, "market_gateway", gateway)
    monkeypatch.setattr(screener_routes, "time", lambda: NOW)
    monkeypatch.setattr(screener_routes, "read_screener_inputs", read)

    response = authenticated_api_client.post(
        "/market/screener",
        json={
            "market": "Kripto",
            "sort": metric("price"),
            "limit": 5,
            "page": 2,
            "filters": [
                {"metric": metric("volume_24h"), "minimum": 1},
                {"metric": metric("price"), "minimum": 30},
            ],
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["coverage"] == {"price": 59, "change_pct": 59, "volume_24h": 58}
    assert result["matched"] == 28
    assert result["pages"] == 6
    assert [row["symbol"] for row in result["rows"]] == universe[47:52][::-1]
    assert result["rows"][0]["values"]["volume_24h"]["value"] == 1000
    read.assert_called_once_with("Kripto", set(universe), set())
    stream.screener_tickers.assert_called_once_with(universe)


def test_ready_indicators_are_reused_without_creating_demand(authenticated_api_client, monkeypatch):
    monkeypatch.setattr(screener_routes, "time", lambda: NOW)
    stream = SimpleNamespace(screener_tickers=lambda _: {})
    gateway = SimpleNamespace(
        symbol_catalog=AsyncMock(return_value={"symbols": ["XYZUSDT", "VOIDUSDT"]}), stream=stream
    )
    monkeypatch.setattr(screener_routes, "market_gateway", gateway)
    hub = market_data.AdvancedMarketData(clock=lambda: NOW)
    custom = CustomIndicatorData(
        clock=lambda: NOW, provider=SimpleNamespace(memory_epoch=lambda: 9)
    )
    custom.live._connection = SimpleNamespace(connected=True)
    monkeypatch.setattr(
        custom.live, "tracker_witness", lambda k: ((SimpleNamespace(time=NOW - 60),), None)
    )
    custom.tracker.rows[("Kripto", "XYZUSDT")] = {
        "epoch": 9,
        "source_time": NOW - 2,
        "received_at": NOW - 1,
        "cells": {"1D": {"bar_time": NOW - 60, "value": 63}},
    }
    hub._custom = custom
    hub._store_series(
        ("Kripto", "XYZUSDT", "1d"),
        (
            Series(
                points=(
                    Point(
                        NOW - 86430,
                        NOW - 30,
                        True,
                        {"ema:1d:20:": 105, "combo:1d::buy": 3, "hunter:1d::sell": 6},
                    ),
                    Point(NOW - 30, NOW + 86370, False, {"ema:1d:20:": 999}),
                ),
                received=NOW - 1,
                source_time=NOW - 30,
                source="binance",
                version="1",
                changed=NOW - 1,
            ),
            None,
        ),
    )
    monkeypatch.setattr(market_data, "_instance", hub)

    fields = ["rsi", "ema20", "combo_buy", "hunter_top"]
    request = {
        "market": "Kripto",
        "filters": [{"metric": metric(field, "1D"), "minimum": 1} for field in fields],
    }
    response = authenticated_api_client.post("/market/screener", json=request)
    assert response.status_code == 200
    result = response.json()
    assert result["matched"] == 1
    values = result["rows"][0]["values"]
    assert [values[field + ":1D"]["value"] for field in fields] == [63, 105, 3, 6]
    assert values["rsi:1D"]["kind"] == "live"
    assert values["ema20:1D"]["kind"] == "closed"
    assert hub._requests == {} and hub._chart_leases == {} and custom.tracker.views == {}

    custom.tracker.rows[("Kripto", "XYZUSDT")]["epoch"] = 8
    expired = authenticated_api_client.post("/market/screener", json=request).json()
    assert expired["matched"] == 0 and expired["coverage"]["rsi:1D"] == 0


@pytest.mark.parametrize(
    "data",
    [
        {"sort": metric("price", "1D")},
        {"sort": metric("ema20", "3W")},
        {"filters": [{"metric": metric("price"), "minimum": 5, "maximum": 1}]},
        {"filters": [{"metric": metric("price"), "minimum": "nan"}]},
        {"limit": 51},
    ],
)
def test_scope_and_numeric_validation(authenticated_api_client, data):
    assert (
        authenticated_api_client.post(
            "/market/screener", json={"market": "BIST", **data}
        ).status_code
        == 422
    )


@pytest.mark.asyncio
async def test_screener_ticker_keeps_zero_separate_from_missing_and_reads_current_connection_only():
    manager = BinanceWebSocketManager()
    manager._ws = SimpleNamespace(closed=False)
    manager.connection_epoch = 3
    for symbol, volume, event in [
        ("ZEROUSDT", "0", int(NOW * 1000)),
        ("MISSINGUSDT", None, int(NOW * 1000)),
        ("UNVERIFIEDUSDT", "20", None),
    ]:
        ticker = manager._parse_mini_ticker({"s": symbol, "c": "2", "q": volume})
        await manager._record_ticker(ticker, event)
    symbols = ["ZEROUSDT", "MISSINGUSDT", "UNVERIFIEDUSDT"]
    result = manager.screener_tickers(symbols)
    assert set(result) == {"ZEROUSDT", "MISSINGUSDT"}
    assert result["ZEROUSDT"][3] == 0
    assert result["MISSINGUSDT"][3] is None
    manager.connection_epoch += 1
    assert manager.screener_tickers(symbols) == {}
