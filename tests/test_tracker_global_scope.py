from datetime import datetime
from types import SimpleNamespace

import pandas as pd
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.private_data_access import PrivateDataAccessMiddleware
from api.routes import rsi_tracker_routes
from api.routes.rsi_tracker_routes import RsiTrackerRequest, TrackerSelection, select_tracker_page
from application.services import advanced_alarm_market_data
from application.services.market_data_service import _delayed_bist_rows
from application.services.rsi_tracker import RsiTrackerData
from infrastructure.persistence import crypto_tracker_display
from infrastructure.providers.exchange_calendar import ISTANBUL


def test_rsi_filters_and_sort_run_before_pagination():
    symbols = [f"COIN{k:03d}USDT" for k in range(71)]
    scores = {(symbol, "1D"): k for k, symbol in enumerate(symbols[:-1])}
    for size in (10, 25, 50, 100):
        selection = TrackerSelection(size=size, sort={"period": "1D", "descending": True})
        page, missing = select_tracker_page(symbols, selection, scores)
        assert page["symbols"][0] == symbols[69]
        assert page["evaluated"] == 70 and missing == [symbols[-1]]
        assert len(page["symbols"]) == min(size, 71)
    page, _ = select_tracker_page(
        symbols,
        TrackerSelection(page=1, size=10, filters=[{"period": "1D", "minimum": 40}]),
        scores,
    )
    assert (page["page"], page["matched"], page["symbols"]) == (1, 30, symbols[50:60])


def test_global_request_accepts_single_character_crypto_base_symbols():
    payload = RsiTrackerRequest.model_validate(
        {
            "view": "test-global-view-1234",
            "market": "Kripto",
            "symbols": ["AUSDT", "BTCUSDT"],
            "periods": ["1D"],
            "selection": {"size": 100},
        }
    )
    assert payload.symbols == ["AUSDT", "BTCUSDT"]


def test_wide_page_rotates_groups_without_adding_provider_demand():
    tracker = RsiTrackerData()
    members = tuple(("Kripto", f"COIN{k}USDT") for k in range(100))
    assert list(tracker.request("tab", members, {"1D"}, 100)) == list(members[:25])
    assert list(tracker.request("tab", members[::-1], {"1D"}, 219)) == list(members[:25])
    assert list(tracker.request("tab", members, {"1D"}, 220)) == list(members[25:50])
    assert list(tracker.request("tab", members, {"1D"}, 340)) == list(members[50:75])
    assert list(tracker.request("tab", members, {"1D"}, 460)) == list(members[75:100])
    assert not tracker.request("tab", (), {"1D"}, 461)


def test_legacy_bist_reads_exclude_recent_intraday_and_partial_daily_rows():
    now = datetime(2026, 12, 15, 12, 30, tzinfo=ISTANBUL)
    candles = pd.Series(
        [1, 2, 3], index=pd.date_range("2026-12-15 11:45", periods=3, freq="15min", tz=ISTANBUL)
    )
    assert _delayed_bist_rows(candles, 15, now=now).tolist() == [1, 2]
    daily = pd.Series([1, 2], index=pd.to_datetime(["2026-12-14", "2026-12-15"]))
    assert _delayed_bist_rows(daily, now=now).tolist() == [1]


def test_binance_checkpoint_survives_restart_as_last_record(tmp_path, monkeypatch):
    now = 1_800_000_000
    monkeypatch.setattr(crypto_tracker_display, "time", lambda: now)
    cache = crypto_tracker_display.CryptoTrackerDisplay(tmp_path)
    price = {"value": 100, "source_time": now - 5, "received_at": now - 3}
    candle = {"value": 40, "kind": "closed", "bar_time": now - 180, "received_at": now - 2}
    cache.checkpoint({"BTCUSDT": {"last_price": price, "cells": {"15m": candle}}})
    restored = crypto_tracker_display.CryptoTrackerDisplay(tmp_path)
    restored.load()
    assert restored.ranking({"15m"}, now) == {("BTCUSDT", "15m"): 40}
    cell = {"value": None, "status": "waiting"}
    row = {"price": None, "source_time": None, "cells": {"15m": cell}}
    restored.enrich({"observed_at": now, "rows": {"BTCUSDT": row}})
    assert cell["status"] == "waiting" and cell["value"] is None
    assert cell["last"]["source"] == "binance_spot" and row["last_price"]["value"] == 100
    assert restored.ranking({"15m"}, now + 86400) == {}


def test_private_tracker_returns_global_scope_and_only_leases_the_result_page(
    monkeypatch, api_auth_users
):
    app = FastAPI()
    app.add_middleware(PrivateDataAccessMiddleware)
    app.include_router(rsi_tracker_routes.router)
    symbols = [f"COIN{i:03}USDT" for i in range(120)]
    requested = []

    def snapshot(view, market, page, periods, *, warm):
        requested.append((page, periods, warm))
        return {"rows": {symbol: {} for symbol in page}}

    custom = SimpleNamespace(
        tracker_saved_rows=lambda: {},
        screener_rsi=lambda market, members, periods, now: {
            (symbol, "1D"): (index % 100, now) for index, symbol in enumerate(symbols)
        },
        tracker_snapshot=snapshot,
    )
    monkeypatch.setattr(
        advanced_alarm_market_data,
        "get_advanced_market_data",
        lambda: SimpleNamespace(custom=custom),
    )
    body = {
        "view": "test-global-view-1234",
        "market": "Kripto",
        "symbols": symbols,
        "periods": ["15m"],
        "selection": {
            "size": 10,
            "filters": [{"period": "1D", "minimum": 90}],
            "sort": {"period": "1D", "descending": True},
        },
    }
    with TestClient(app) as client:
        assert client.post("/market/rsi-tracker", json=body).status_code == 401
        token = api_auth_users.create_access_token({"sub": "admin"})
        response = client.post(
            "/market/rsi-tracker", json=body, headers={"Authorization": "Bearer " + token}
        )
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "private, no-store"
    assert response.json()["selection"]["evaluated"] == 120
    assert requested == [(symbols[90:100][::-1], ["15m", "1D"], [])]


def test_global_scope_distinguishes_numeric_short_and_unprepared_crypto(
    tmp_path, monkeypatch, api_auth_users
):
    now = 1_800_000_000
    monkeypatch.setattr(crypto_tracker_display, "time", lambda: now)
    monkeypatch.setattr(rsi_tracker_routes, "time", lambda: now)
    cache = crypto_tracker_display.CryptoTrackerDisplay(tmp_path)
    cache.checkpoint(
        {
            "BTCUSDT": {
                "cells": {
                    "1D": {
                        "value": 42,
                        "kind": "closed",
                        "bar_time": now - 86400,
                        "received_at": now,
                    }
                }
            },
            "AUSDT": {"cells": {}, "insufficient": {"1D": {"closed_bars": 7, "received_at": now}}},
        }
    )
    app = FastAPI()
    app.add_middleware(PrivateDataAccessMiddleware)
    app.include_router(rsi_tracker_routes.router)
    app.state.crypto_tracker_display = cache

    def snapshot(view, market, page, periods, *, warm):
        return {
            "observed_at": now,
            "rows": {
                symbol: {
                    "price": None,
                    "cells": {period: {"status": "waiting", "value": None} for period in periods},
                }
                for symbol in page
            },
        }

    custom = SimpleNamespace(
        tracker_saved_rows=lambda: {}, screener_rsi=lambda *args: {}, tracker_snapshot=snapshot
    )
    monkeypatch.setattr(
        advanced_alarm_market_data,
        "get_advanced_market_data",
        lambda: SimpleNamespace(custom=custom),
    )
    body = {
        "view": "test-global-short-1234",
        "market": "Kripto",
        "symbols": ["BTCUSDT", "AUSDT", "BUSDT"],
        "periods": ["1D"],
        "selection": {"size": 10, "sort": {"period": "1D"}},
    }
    with TestClient(app) as client:
        token = api_auth_users.create_access_token({"sub": "admin"})
        response = client.post(
            "/market/rsi-tracker", json=body, headers={"Authorization": "Bearer " + token}
        )
    assert response.status_code == 200
    payload = response.json()
    assert payload["universe_coverage"] == {"numeric": 1, "insufficient": 1, "total": 3}
    assert payload["selection"]["evaluated"] == 1
    assert payload["rows"]["AUSDT"]["cells"]["1D"]["closed_bars"] == 7
    assert payload["rows"]["AUSDT"]["cells"]["1D"]["status"] == "insufficient"
    assert payload["rows"]["BUSDT"]["cells"]["1D"]["status"] == "waiting"


def test_history_only_spot_names_are_separate_from_bist_and_streams(tmp_path, monkeypatch):
    from pydantic import ValidationError

    name = "\u725b\u6765USDT"
    body = {
        "view": "historical-rest-only",
        "symbols": [name],
        "periods": ["1D"],
        "market": "Kripto",
    }
    assert RsiTrackerRequest.model_validate(body).symbols == [name]
    for market, symbol in (("BIST", name), ("Kripto", "A/" + name), ("Kripto", "A" + name)):
        with pytest.raises(ValidationError):
            RsiTrackerRequest.model_validate({**body, "market": market, "symbols": [symbol]})
    now = 1_800_000_000
    monkeypatch.setattr(crypto_tracker_display, "time", lambda: now)
    cache = crypto_tracker_display.CryptoTrackerDisplay(tmp_path)
    point = {"value": 41, "kind": "closed", "bar_time": now - 90000, "received_at": now}
    cache.checkpoint({name: {"cells": {"1D": point}}})
    restored = crypto_tracker_display.CryptoTrackerDisplay(tmp_path)
    restored.load()
    assert restored.ranking({"1D"}, now) == {(name, "1D"): 41}


def test_fresh_monthly_close_replaces_old_open_observation_without_reverting(tmp_path, monkeypatch):
    now = 1_800_000_000
    monkeypatch.setattr(crypto_tracker_display, "time", lambda: now)
    cache = crypto_tracker_display.CryptoTrackerDisplay(tmp_path)
    previous = {"value": 40, "kind": "candle", "bar_time": now - 90000, "received_at": now - 72000}
    closed = {"value": 60, "kind": "closed", "bar_time": now - 2800000, "received_at": now - 10}
    for point in (previous, closed, previous):
        cache.checkpoint({"BTCUSDT": {"cells": {"1M": point}}})
    assert cache.ranking({"1M"}, now) == {("BTCUSDT", "1M"): 60}
    cell = {"status": "waiting", "value": None, "last": previous}
    cache.enrich({"observed_at": now, "rows": {"BTCUSDT": {"price": None, "cells": {"1M": cell}}}})
    assert cell["last"]["value"] == 60
    assert not cache.prefer_observation("BTCUSDT", "1M", previous, now)
    cache.checkpoint({"BTCUSDT": {"cells": {"1M": dict(previous, received_at=now)}}})
    assert cache.ranking({"1M"}, now) == {("BTCUSDT", "1M"): 40}


def test_closed_mode_survives_developing_observation_and_reload(tmp_path):
    from time import time

    from infrastructure.persistence.crypto_tracker_display import CryptoTrackerDisplay

    now = time()
    cache = CryptoTrackerDisplay(tmp_path)
    for i, kind in enumerate(("closed", "candle")):
        point = {
            "value": 20 + i,
            "received_at": now - 1 + i,
            "kind": kind,
            "bar_time": now - 3600 + i * 900,
        }
        cache.checkpoint({"BTCUSDT": {"cells": {"15m": point}}})
    restored = CryptoTrackerDisplay(tmp_path)
    restored.load()
    assert restored.rows["BTCUSDT"]["cells"]["15m"]["value"] == 21
    assert not list(restored.closed_readings(["BTCUSDT"], ["15m"], now))
    point = next(restored.closed_readings(["BTCUSDT"], ["15m"], now, include_stale=True))[2]
    assert point["value"] == 20 and point["current"] is False


def test_explicit_mode_uses_same_source_for_global_sort_and_cells(
    tmp_path, monkeypatch, api_auth_users
):
    from datetime import UTC

    from infrastructure.persistence.crypto_tracker_display import CryptoTrackerDisplay

    # Use a real daily boundary. A fractional wall clock can round up when
    # converted to datetime, placing the synthetic close after its receipt.
    now = datetime(2026, 12, 30, tzinfo=UTC).timestamp()
    monkeypatch.setattr(crypto_tracker_display, "time", lambda: now)
    monkeypatch.setattr(rsi_tracker_routes, "time", lambda: now)
    cache = CryptoTrackerDisplay(tmp_path)
    symbols = ["BTCUSDT", "ETHUSDT"]
    cache.checkpoint(
        {
            s: {
                "cells": {
                    "1D": {
                        "value": 20 + i,
                        "kind": "closed",
                        "bar_time": now - 86400,
                        "received_at": now,
                    }
                }
            }
            for i, s in enumerate(symbols)
        }
    )
    app = FastAPI()
    app.add_middleware(PrivateDataAccessMiddleware)
    app.include_router(rsi_tracker_routes.router)
    app.state.crypto_tracker_display = cache

    def snapshot(view, market, page, periods, *, warm):
        return {
            "observed_at": now,
            "rows": {
                s: {"cells": {"1D": {"status": "ready", "value": 80 - symbols.index(s)}}}
                for s in page
            },
        }

    custom = SimpleNamespace(
        tracker_snapshot=snapshot,
        screener_rsi=lambda *args: {(s, "1D"): (80 - i, now) for i, s in enumerate(symbols)},
    )
    monkeypatch.setattr(
        advanced_alarm_market_data,
        "get_advanced_market_data",
        lambda: SimpleNamespace(custom=custom),
    )
    with TestClient(app) as client:
        token = api_auth_users.create_access_token({"sub": "admin"})
        for mode in ("closed", "developing"):
            response = client.post(
                "/market/rsi-tracker",
                headers={"Authorization": "Bearer " + token},
                json={
                    "view": "test-global-view-1234",
                    "market": "Kripto",
                    "symbols": symbols,
                    "periods": ["1D"],
                    "mode": mode,
                    "selection": {"sort": {"period": "1D"}},
                },
            )
            assert response.status_code == 200
            data = response.json()
            first = data["selection"]["symbols"][0]
            cell = data["rows"][first]["cells"]["1D"]
            if mode == "closed":
                assert (
                    first == "BTCUSDT"
                    and cell["status"] == "candle"
                    and cell["value"] is None
                    and cell["last"]["value"] == 20
                )
            else:
                assert first == "ETHUSDT" and cell["value"] == 79 and "last" not in cell


def test_crypto_developing_mode_scores_all_unleased_pairs_from_seeds_and_tickers(
    tmp_path, monkeypatch, api_auth_users
):
    from datetime import UTC

    from application.services.crypto_tracker_warmup import closed_observation
    from infrastructure.binance_market_gateway import market_gateway
    from infrastructure.persistence.crypto_tracker_display import CryptoTrackerDisplay

    base_day = datetime(2026, 12, 1, tzinfo=UTC)
    now = datetime(2026, 12, 30, 10, 0, tzinfo=UTC).timestamp()
    monkeypatch.setattr(crypto_tracker_display, "time", lambda: now)
    monkeypatch.setattr(rsi_tracker_routes, "time", lambda: now)

    cache = CryptoTrackerDisplay(tmp_path)
    symbols = [f"COIN{i:03d}USDT" for i in range(30)]
    observed = {}
    for symbol in symbols:
        bars = [
            {
                "time": (base_day + pd.Timedelta(days=d)).strftime("%Y-%m-%d"),
                "close": 100.0 + (d % 4) * 2.0,
            }
            for d in range(29)
        ]
        result = closed_observation(bars, "1d", now - 60, cutoff=now)
        assert result is not None
        point, quote = result
        assert "seed" in point
        observed[symbol] = {"cells": {"1D": point}, "last_price": quote}
    cache.checkpoint(observed)

    # COIN029USDT (outside the first 25-symbol lease!) drops sharply in live miniTicker.
    tickers = dict.fromkeys(symbols, (now - 2, 103.0, now - 2))
    tickers["COIN029USDT"] = (now - 2, 70.0, now - 2)
    monkeypatch.setattr(market_gateway.stream, "screener_tickers", lambda _syms: tickers)

    app = FastAPI()
    app.add_middleware(PrivateDataAccessMiddleware)
    app.include_router(rsi_tracker_routes.router)
    app.state.crypto_tracker_display = cache

    def snapshot(view, market, page, periods, *, warm):
        return {
            "observed_at": now,
            "rows": {
                s: {"cells": {p: {"status": "waiting", "value": None} for p in periods}}
                for s in page
            },
        }

    custom = SimpleNamespace(
        tracker_saved_rows=lambda: {},
        screener_rsi=lambda *args: {},
        tracker_snapshot=snapshot,
    )
    monkeypatch.setattr(
        advanced_alarm_market_data,
        "get_advanced_market_data",
        lambda: SimpleNamespace(custom=custom),
    )
    with TestClient(app) as client:
        token = api_auth_users.create_access_token({"sub": "admin"})
        response = client.post(
            "/market/rsi-tracker",
            headers={"Authorization": "Bearer " + token},
            json={
                "view": "test-global-developing-seeds",
                "market": "Kripto",
                "symbols": symbols,
                "periods": ["1D"],
                "mode": "developing",
                "selection": {
                    "size": 10,
                    "filters": [{"period": "1D", "maximum": 30}],
                    "sort": {"period": "1D", "descending": False},
                },
            },
        )
    assert response.status_code == 200
    data = response.json()
    assert data["selection"]["evaluated"] == 30
    assert data["selection"]["symbols"] == ["COIN029USDT"]
    cell = data["rows"]["COIN029USDT"]["cells"]["1D"]
    assert cell["status"] == "candle"
    assert cell["last"]["kind"] == "candle" and cell["last"]["value"] < 30


def test_crypto_14_closed_bars_emit_developing_seed_and_advance_preserves_seed(
    tmp_path, monkeypatch
):
    from datetime import UTC

    from application.services.crypto_tracker_warmup import _closed_prices, _developing_seed
    from application.services.custom_indicators.core import Bar, rsi_values
    from application.services.rsi_tracker import TrackerSeed
    from infrastructure.persistence.crypto_tracker_display import CryptoTrackerDisplay

    base_day = datetime(2026, 12, 16, tzinfo=UTC)
    now = datetime(2026, 12, 30, 10, 0, tzinfo=UTC).timestamp()
    monkeypatch.setattr(crypto_tracker_display, "time", lambda: now)

    # 14 closed daily bars (Dec 16..29) -> closed mode is insufficient (14/15),
    # while developing mode with Dec 30 live ticker computes the 15th bar's exact Wilder RSI.
    closes = [100.0 + (i % 4) * 2.0 for i in range(14)]
    bars = [
        {"time": (base_day + pd.Timedelta(days=i)).strftime("%Y-%m-%d"), "close": closes[i]}
        for i in range(14)
    ]
    closed = _closed_prices(bars, "1d", now)
    dev_seed = _developing_seed(closed, "1d")
    assert dev_seed is not None and dev_seed[1] == 13

    cache = CryptoTrackerDisplay(tmp_path)
    cache.checkpoint(
        {
            "NEW14USDT": {
                "cells": {},
                "insufficient": {"1D": {"closed_bars": 14, "received_at": now, "seed": dev_seed}},
            }
        }
    )
    assert ("NEW14USDT", "1D") in cache.insufficient({"1D"}, now)
    dev = cache.developing(["NEW14USDT"], ["1D"], {"NEW14USDT": (now - 1, 92.0, now - 1)}, now)
    assert ("NEW14USDT", "1D") in dev
    expected = rsi_values([*closes, 92.0], 14)[-1]
    assert dev["NEW14USDT", "1D"]["value"] == pytest.approx(expected, abs=1e-9)
    assert dev["NEW14USDT", "1D"]["warmup_bars"] == 15

    # Live RsiTrackerData.advance() keeps seed & warmup_bars so developing() survives rollovers.
    tracker = RsiTrackerData()
    bar_objs = [
        Bar(
            (base_day + pd.Timedelta(days=i)).timestamp(),
            (base_day + pd.Timedelta(days=i + 1)).timestamp(),
            100.0,
            105.0,
            95.0,
            100.0 + (i % 5),
            i < 15,
        )
        for i in range(16)
    ]
    key = ("Kripto", "BTCUSDT", "1D")
    tracker.install(key, TrackerSeed.build(bar_objs, epoch=1, now=now - 10))
    next_open = Bar(
        bar_objs[-1].end,
        bar_objs[-1].end + 86400,
        102.0,
        103.0,
        101.0,
        102.5,
        False,
    )
    tracker.advance(key, bar_objs[-1], next_open, now)
    saved = tracker.display[("Kripto", "BTCUSDT")].cells["1D"]
    assert saved["kind"] == "closed" and "seed" in saved and saved["warmup_bars"] == 16
