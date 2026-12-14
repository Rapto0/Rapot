import sqlite3
import threading
from datetime import datetime
from unittest.mock import Mock

import pandas as pd
import pytest
from starlette.requests import Request

from api import main as api_main
from api.routes import system_routes
from application.services.market_data_service import build_candles_payload
from tests.test_api_market_analysis import _build_report


def test_logs_filter_and_page_with_bounded_reads(authenticated_api_client, monkeypatch, tmp_path):
    path = tmp_path / "trading_bot.log"
    monkeypatch.setattr(system_routes, "LOG_PATH", path)
    old = "time | ERROR | İlk Türkçe kayıt\n".encode()
    padding = "time | INFO | günlük kayıt\n".encode()
    newest = b"time | WARNING | warning\ntime | CRITICAL | critical\n"
    path.write_bytes(old + padding * (system_routes.LOG_BLOCK_BYTES // len(padding) + 4) + newest)

    first = authenticated_api_client.get("/logs", params={"level": "ERROR"})
    assert first.status_code == 200
    assert [entry["message"] for entry in first.json()] == ["critical"]
    cursor = first.headers["x-next-log-cursor"]
    with path.open("ab") as stream:
        stream.write(b"time | ERROR | appended\n")
    second = authenticated_api_client.get("/logs", params={"level": "ERROR", "before": cursor})
    assert second.status_code == 200
    assert [entry["message"] for entry in second.json()] == ["İlk Türkçe kayıt"]
    assert "x-next-log-cursor" not in second.headers

    path.rename(path.with_suffix(".1"))
    path.write_bytes(newest)
    assert authenticated_api_client.get("/logs", params={"before": cursor}).status_code == 409
    assert authenticated_api_client.get("/logs", params={"before": "bad"}).status_code == 422


def test_log_errors_are_distinct_from_an_empty_page(
    authenticated_api_client, monkeypatch, tmp_path
):
    path = tmp_path / "trading_bot.log"
    monkeypatch.setattr(system_routes, "LOG_PATH", path)
    empty = authenticated_api_client.get("/logs")
    assert empty.status_code == 200 and empty.json() == []
    assert authenticated_api_client.get("/logs", params={"before": "1.2.3"}).status_code == 409
    path.mkdir()
    refused = authenticated_api_client.get("/logs")
    assert refused.status_code == 503
    assert refused.json()["detail"] == "Log dosyası şu anda okunamıyor."


def test_cache_keeps_legacy_rows_and_records_reads_without_writing_stats():
    from price_cache import CACHE_DB_PATH, price_cache

    frame = pd.DataFrame({"Close": [10.0]}, index=pd.DatetimeIndex(["2015-01-02"]))
    assert price_cache.set("THYAO", "BIST", frame)
    with sqlite3.connect(CACHE_DB_PATH) as connection:
        assert connection.execute("PRAGMA journal_mode").fetchone() == ("wal",)
        connection.execute(
            "INSERT INTO cache_stats (stat_date, cache_hits, cache_misses, api_calls_saved) "
            "VALUES (?, 7, 3, 7)",
            (datetime.now().date().isoformat(),),
        )

    assert price_cache.get("THYAO", "BIST")["Close"].to_list() == [10]
    assert price_cache.get("MISSING", "BIST") is None
    stats = price_cache.get_stats()
    assert (stats["today_hits"], stats["today_misses"], stats["api_calls_saved"]) == (8, 4, 8)
    with sqlite3.connect(CACHE_DB_PATH) as connection:
        assert connection.execute(
            "SELECT cache_hits, cache_misses FROM cache_stats"
        ).fetchone() == (7, 3)


@pytest.mark.asyncio
async def test_chart_and_strategy_share_daily_history_without_blocking_the_event_loop(monkeypatch):
    import data_loader
    from price_cache import BIST_HISTORY_START
    from strategy_inspector import _load_market_data

    loop_thread = threading.get_ident()
    frame = pd.DataFrame(
        {"Open": 9.0, "High": 11.0, "Low": 8.0, "Close": 10.0, "Volume": 54},
        index=pd.DatetimeIndex(["2010-01-04", "2014-12-31", "2015-01-02", "2026-12-11"]),
    )
    frame.attrs["source_hint"] = "isyatirim"

    def load_history(symbol, start_date, *, historical):
        assert threading.get_ident() != loop_thread
        assert (symbol, start_date, historical) == ("THYAO", BIST_HISTORY_START, True)
        return frame.copy()

    history = Mock(side_effect=load_history)
    monkeypatch.setattr(data_loader, "get_bist_data", history)
    candles = await build_candles_payload(
        symbol="THYAO.IS",
        market_type="BIST",
        timeframe="1D",
        limit=10,
        provider=Mock(),
        logger=Mock(),
    )
    assert candles["source"] == "isyatirim"
    assert candles["count"] == 4

    def inspect_strategy(**kwargs):
        assert threading.get_ident() != loop_thread
        symbol, market, data = _load_market_data(kwargs["symbol"], "BIST")
        assert (symbol, market) == ("THYAO", "BIST")
        assert list(data.index.strftime("%Y-%m-%d")) == ["2015-01-02", "2026-12-11"]
        return _build_report()

    inspector = Mock(side_effect=inspect_strategy)
    monkeypatch.setattr(api_main, "inspect_strategy", inspector)
    report = await api_main.get_strategy_inspector.__wrapped__(
        Request({"type": "http"}),
        symbol="THYAO",
        strategy="HUNTER",
        market_type="BIST",
    )
    assert report.symbol == "THYAO"
    inspector.assert_called_once()
    history.assert_called_once()
