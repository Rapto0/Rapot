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
    assert (result["universe"], result["matched"], result["pages"]) == (632, 632, 26)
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


def test_archive_projection_timestamps_coverage_and_complete_scores(
    authenticated_api_client, monkeypatch, tmp_path
):
    from datetime import UTC, datetime, timedelta

    import pandas as pd

    from application.services.bist_screener import warm_legacy_summaries
    from application.services.server_alarm_evaluator import _indicator_value
    from infrastructure.providers.bist_archive import BistArchive, project

    now = datetime(2026, 12, 25, 16, tzinfo=UTC)
    rows = [
        {
            "time": (now - timedelta(days=119 - i)).date().isoformat(),
            "open": 20 + i % 5,
            "high": 32 + i % 7,
            "low": 16 - i % 10,
            "close": 19 + i % 12,
            "volume": 1000 + i,
        }
        for i in range(120)
        if (now - timedelta(days=119 - i)).weekday() < 5
    ]
    archive = BistArchive(tmp_path / "db")
    daily = project(rows, now.timestamp())
    archive.records = {
        "DOAS": {k: v for k, v in daily.items() if k not in {"indicators", "volume"}}
    }
    archive.daily = Mock(return_value=rows)
    warm_legacy_summaries(archive)
    assert "indicators" not in daily
    assert {k: v for k, v in archive.records["DOAS"].items() if k != "indicators"} == daily
    daily = archive.records["DOAS"]
    archive.records["THYAO"] = {**daily, "volume": None}
    archive.records["DMLKT"] = {**daily, "date": "2026-12-23"}
    monkeypatch.setattr(api_main.app.state, "bist_archive", archive, raising=False)
    monkeypatch.setattr(screener_routes, "time", now.timestamp)

    fields = ["rsi", "ema20", "ema_trend", "combo_buy", "combo_sell", "hunter_dip", "hunter_top"]
    payload = {
        "market": "BIST",
        "sort": metric("price"),
        "filters": [{"metric": metric(key, "1D"), "minimum": -1} for key in fields],
    }
    response = authenticated_api_client.post("/market/screener", json=payload)
    assert response.status_code == 200
    result = response.json()
    assert [r["symbol"] for r in result["rows"]] == ["DOAS", "THYAO"]
    assert result["coverage"]["volume_24h"] == 1
    values = result["rows"][0]["values"]
    assert values["volume_24h"]["value"] == 1119
    assert values["price"]["value"] == 30
    assert all(
        item["kind"] == "closed" and item["as_of"] == daily["last_price"]["source_time"]
        for item in values.values()
    )
    assert values["ema_trend:1D"]["value"] == 1
    assert values["rsi:1D"]["value"] == archive.ranking(["1D"], now.timestamp())[("DOAS", "1D")]
    frame = pd.DataFrame(rows).rename(columns=str.title)
    frame.index = pd.DatetimeIndex(frame.Time)
    for name, strategy, side in (
        ("combo_buy", "combo", "dip"),
        ("combo_sell", "combo", "top"),
        ("hunter_dip", "hunter", "dip"),
        ("hunter_top", "hunter", "top"),
    ):
        assert values[f"{name}:1D"]["value"] == _indicator_value(frame, strategy, side, "1d")
    archive.daily.assert_called_once_with("DOAS")


def test_archive_delayed_price_never_uses_future_or_old_session_data(tmp_path):
    from datetime import UTC, datetime

    from application.services.market_screener import ScreenerQuery, scan_market
    from infrastructure.providers.bist_archive import BistArchive, expected_session

    now = datetime(2026, 12, 28, 11, tzinfo=UTC).timestamp()
    archive = BistArchive(tmp_path / "db")
    symbols = [f"TEST{i:02d}" for i in range(26)]
    archive.records = {
        symbol: {
            "date": expected_session(now),
            "cells": {},
            "short": {},
            "volume": 0,
            "last_price": {"value": 50, "source": "bist_archive", "source_time": now - 3 * 86400},
        }
        for symbol in symbols
    }
    archive.intraday = {
        s: {
            "date": "2026-12-28",
            "today": {"close": 50 + i},
            "cells": {},
            "short": {},
            "end": now - 900 if i < 25 else now - 899,
        }
        for i, s in enumerate(symbols)
    }

    def scan(page):
        query = ScreenerQuery(
            market="BIST",
            sort=metric("change_pct"),
            page=page,
            limit=10,
            filters=[{"metric": metric("price"), "minimum": 55}],
        )
        return scan_market(query, symbols, {}, None, now, archive=archive)

    first = scan(1)
    assert (first.matched, first.pages, first.coverage["change_pct"]) == (20, 2, 25)
    assert [row.symbol for row in first.rows + scan(2).rows] == symbols[5:25][::-1]
    price = first.rows[0].values["price"]
    assert (price.source, price.as_of, price.kind) == ("bist_delayed", now - 900, "closed")
    assert first.rows[0].values["volume_24h"].value == 0


def test_screener_and_bist_tracker_rank_identical_closed_cells_across_all_pages(tmp_path):
    from datetime import UTC, datetime

    from api.routes.rsi_tracker_routes import TrackerSelection, select_tracker_page
    from application.services.bist_share_universe import share_universe
    from application.services.market_screener import ScreenerQuery, scan_market
    from application.services.rsi_tracker import NATIVE_TIMEFRAMES
    from infrastructure.providers.bist_archive import FAST_PERIODS, BistArchive, expected_session

    now = datetime(2026, 12, 25, 16, tzinfo=UTC).timestamp()
    day = expected_session(now)
    archive = BistArchive(tmp_path / "db")
    symbols = share_universe().symbols
    for index, symbol in enumerate(symbols):
        stamp = day if index else "2026-12-24"
        daily = archive.records[symbol] = {"date": stamp, "cells": {}, "short": {}}
        fast = archive.intraday[symbol] = {"date": stamp, "cells": {}, "short": {}}
        for n, period in enumerate(NATIVE_TIMEFRAMES):
            row = fast if period in FAST_PERIODS else daily
            row["cells"][period] = {
                "date": stamp,
                "value": (index + n) % 101,
                "bar_end": now - 3600,
                "source": "bist_archive" if row is daily else "bist_intraday_archive",
            }
    scores = archive.ranking(NATIVE_TIMEFRAMES, now)
    for n, period in enumerate(NATIVE_TIMEFRAMES):
        desc = bool(n % 2)
        selection = TrackerSelection(
            size=50,
            filters=[{"period": period, "minimum": 20}],
            sort={"period": period, "descending": desc},
        )
        query = ScreenerQuery(
            market="BIST",
            limit=50,
            sort=metric("rsi", period),
            descending=desc,
            filters=[{"metric": metric("rsi", period), "minimum": 20}],
        )
        for page in range(13):
            selection.page, query.page = page, page + 1
            expected, _ = select_tracker_page(symbols, selection, scores)
            observed = scan_market(query, symbols, {}, None, now, archive=archive)
            assert observed.coverage[f"rsi:{period}"] == len(symbols) - 1
            assert [row.symbol for row in observed.rows] == expected["symbols"]
            if observed.pages == observed.page:
                break


def test_crypto_fallback_only_accepts_valid_completed_tracker_rsi(tmp_path):
    from application.services.market_screener import ScreenerQuery, scan_market
    from infrastructure.persistence.crypto_tracker_display import CryptoTrackerDisplay

    cache = CryptoTrackerDisplay(tmp_path)
    for name, kind, age, received in [
        ("CLOSEDUSDT", "closed", 1200, 10),
        ("OPENUSDT", "candle", 1200, 10),
        ("UNFINISHEDUSDT", "closed", 300, 10),
        ("EXPIREDUSDT", "closed", 90000, 86500),
    ]:
        cache.rows[name] = {
            "cells": {
                "15m": {
                    "kind": kind,
                    "bar_time": NOW - age,
                    "value": 56,
                    "received_at": NOW - received,
                }
            }
        }
    query = ScreenerQuery(
        market="Kripto", filters=[{"metric": metric("rsi", "15m"), "minimum": 20}]
    )
    result = scan_market(
        query, cache.rows, {}, lambda *_: ({}, {}, None), NOW, crypto_display=cache
    )
    assert [row.symbol for row in result.rows] == ["CLOSEDUSDT"]
    item = result.rows[0].values["rsi:15m"]
    assert (item.source, item.kind, item.as_of) == ("binance_checkpoint", "closed", NOW - 300)
