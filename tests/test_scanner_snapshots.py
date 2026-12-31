"""Versioned pages must freeze both order and cells and stay bound to the session."""

from itertools import product
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from api import snapshot_pages
from api.private_data_access import PrivateDataAccessMiddleware
from api.routes import rsi_tracker_routes as tracker
from api.routes import screener_routes as screener
from application.services import advanced_alarm_market_data
from application.services.rsi_tracker import NATIVE_TIMEFRAMES
from infrastructure.persistence.crypto_tracker_display import CryptoTrackerDisplay

NOW = 1_800_000_000


def test_1024_selections_and_512_moving_second_pages():
    store = snapshot_pages.SnapshotPages()
    stable = moved = 0
    for size, (market, count), mode, tf, reverse, filtered in product(
        (10, 25, 50, 100),
        (("BIST", 632), ("Kripto", 542)),
        ("closed", "developing"),
        NATIVE_TIMEFRAMES,
        (True, False),
        (True, False),
    ):
        suffix = "USDT" if market == "Kripto" else ""
        symbols = [f"S{i:04d}{suffix}" for i in range(count)]
        prices = {
            (s, tf): (i * 7 + 3 * (mode == "developing")) % 101
            for i, s in enumerate(symbols)
            if i % 19
        }
        criteria = (
            [{"period": tf, "minimum": 10}, {"period": tf, "maximum": 95}] if filtered else []
        )
        payload = tracker.RsiTrackerRequest(
            view="matrix-snapshot-test",
            market=market,
            mode=mode,
            symbols=symbols,
            periods=[tf],
            selection={
                "size": size,
                "filters": criteria,
                "sort": {"period": tf, "descending": reverse},
            },
        )
        order, _ = tracker.select_tracker_page(symbols, payload.selection, prices, all_symbols=True)
        buckets = {}
        for s in symbols:
            value = prices.get((s, tf))
            if not filtered or value is not None and 10 <= value <= 95:
                buckets.setdefault(value, []).append(s)
        blanks = buckets.pop(None, [])
        expected = [s for v in sorted(buckets, reverse=reverse) for s in buckets[v]] + blanks
        assert order["symbols"] == expected
        stable += 1
        if not filtered:
            scope = snapshot_pages.scope_key(SimpleNamespace(username="matrix"), payload)
            key = store.put(
                b"session",
                scope,
                (
                    {"rows": {s: prices.get((s, tf)) for s in expected[i : i + size]}}
                    for i in range(0, len(expected), size)
                ),
            )
            before = prices[expected[size], tf]
            prices[expected[size], tf] = 100 if reverse else 0
            first = store.read(b"session", scope, key, 0)["rows"]
            second = store.read(b"session", scope, key, 1)["rows"]
            assert [*first, *second] == expected[: size * 2]
            assert second[expected[size]] == before
            moved += 1
    assert (stable, moved) == (1024, 512)


def test_snapshot_idle_absolute_expiry_capacity_and_wrong_scopes(monkeypatch):
    now = 0
    monkeypatch.setattr(snapshot_pages, "monotonic", lambda: now)
    store = snapshot_pages.SnapshotPages()
    keys = [store.put(b"s", b"q", [{"rows": [i]}]) for i in range(5)]

    def rejected(session, scope, key):
        with pytest.raises(HTTPException) as exc:
            store.read(session, scope, key, 0)
        assert exc.value.status_code == 409

    rejected(b"s", b"q", keys[0])
    rejected(b"other", b"q", keys[-1])
    rejected(b"s", b"other", keys[-1])
    for instant in (120, 240, 360, 480, 599):
        now = instant
        assert store.read(b"s", b"q", keys[-1], 0)["rows"] == [4]
    rejected(b"s", b"q", keys[1])
    now = 600
    rejected(b"s", b"q", keys[-1])
    monkeypatch.setattr(snapshot_pages, "MAX_BYTES", 100)
    with pytest.raises(HTTPException) as exc:
        store.put(b"s", b"q", [{"rows": list(range(100))}])
    assert exc.value.status_code == 503


def test_tracker_locked_round_trip_missing_data_and_logout(api_auth_users, monkeypatch, tmp_path):
    app = FastAPI()
    app.add_middleware(PrivateDataAccessMiddleware)
    app.include_router(tracker.router)
    app.include_router(api_auth_users.router)
    monkeypatch.setattr(tracker, "time", lambda: NOW)
    cache = app.state.crypto_tracker_display = CryptoTrackerDisplay(tmp_path)
    symbols = [f"TEST{i:02}USDT" for i in range(21)]
    for i, symbol in enumerate(symbols):
        age = 21600 if i == 0 else 0
        point = {
            "bar_time": NOW - age - 900,
            "received_at": NOW - age,
            "value": i,
            "kind": "closed",
        }
        cache.closed[symbol] = {"cells": {"15m": point}}
    calls = []

    def lease(_view, _market, symbols, _periods, *, warm):
        calls.append(symbols)
        return {"rows": {}, "source": "binance_spot", "length": 14}

    monkeypatch.setattr(
        advanced_alarm_market_data,
        "get_advanced_market_data",
        lambda: SimpleNamespace(custom=SimpleNamespace(tracker_snapshot=lease)),
    )
    api_auth_users.authenticate_user.__globals__["USERS_DB"]["user"]["is_admin"] = True

    def auth(user="admin"):
        return {"Authorization": "Bearer " + api_auth_users.create_access_token({"sub": user})}

    body = {
        "market": "Kripto",
        "view": "scanner-snapshot-test",
        "mode": "closed",
        "symbols": symbols,
        "periods": ["15m"],
        "selection": {"size": 10, "filters": [{"period": "15m"}], "sort": {"period": "15m"}},
    }
    path = "/market/rsi-tracker"
    with TestClient(app, headers=auth()) as client:
        first = client.post(path, json=body).json()
        assert first["selection"]["matched"] == 20
        assert first["universe_coverage"]["numeric"] == 20
        assert list(first["rows"]) == symbols[1:11]
        cache.closed[symbols[11]]["cells"]["15m"]["value"] = 0
        second = {
            **body,
            "selection": {**body["selection"], "page": 1},
            "snapshot_id": first["snapshot_id"],
        }
        result = client.post(path, json=second).json()
        assert list(result["rows"]) == symbols[11:]
        assert result["rows"][symbols[11]]["cells"]["15m"]["last"]["value"] == 11
        assert result["observed_at"] == first["observed_at"]
        assert client.post(path, json=second, headers=auth()).status_code == 409
        assert client.post(path, json=second, headers=auth("user")).status_code == 409
        for change in (
            {"mode": "developing"},
            {"symbols": symbols[:-1]},
            {"periods": ["2D"]},
            {"selection": {"size": 25}},
            {"view": "another-view-123456"},
        ):
            assert client.post(path, json={**second, **change}).status_code == 409
        assert client.post("/auth/logout").status_code == 200
        assert client.post(path, json=second).status_code == 409
    assert calls == [symbols[1:11], symbols[11:]]


def test_screener_pinned_pages_do_not_reread_mutating_feed(authenticated_api_client, monkeypatch):
    symbols = [f"TEST{i:03}USDT" for i in range(220)]
    ticks = {s: (NOW, i + 1, 5, 100) for i, s in enumerate(symbols)}
    catalog = AsyncMock(return_value={"symbols": symbols})
    stream = SimpleNamespace(screener_tickers=Mock(return_value=ticks))
    monkeypatch.setattr(
        screener, "market_gateway", SimpleNamespace(symbol_catalog=catalog, stream=stream)
    )
    monkeypatch.setattr(screener, "time", lambda: NOW)
    monkeypatch.setattr(screener, "read_screener_inputs", lambda *_: ({}, {}, None))
    path = "/market/screener"
    for limit in (10, 25, 50, 100):
        body = {"market": "Kripto", "sort": {"field": "price"}, "descending": False, "limit": limit}
        first = authenticated_api_client.post(path, json=body).json()
        assert first["page"] == 1
        changed = symbols[limit]
        previous = ticks[changed]
        ticks[changed] = (NOW, 0.5, 8, 160)
        request = {**body, "page": 2, "snapshot_id": first["snapshot_id"]}
        data = authenticated_api_client.post(path, json=request).json()
        assert data["rows"][0]["values"]["price"]["value"] == previous[1]
        assert [row["symbol"] for row in first["rows"] + data["rows"]] == symbols[: 2 * limit]
        assert (
            authenticated_api_client.post(path, json={**request, "search": "a"}).status_code == 409
        )
        ticks[changed] = previous
    assert catalog.await_count == stream.screener_tickers.call_count == 4


@pytest.mark.parametrize("market", ["Kripto", "BIST"])
def test_scanner_snapshot_rechecks_source_grants_on_every_page(
    authenticated_api_client, monkeypatch, market
):
    import api.main as api_main
    from infrastructure.providers.market_registry import market_providers
    from infrastructure.providers.market_rights import MarketRights

    archive = market_providers.bist_archive
    monkeypatch.setattr(api_main.app.state, "bist_archive", archive, raising=False)
    catalog = AsyncMock(return_value={"symbols": ["BTCUSDT"]})
    stream = SimpleNamespace(screener_tickers=Mock(return_value={}))
    monkeypatch.setattr(
        screener, "market_gateway", SimpleNamespace(symbol_catalog=catalog, stream=stream)
    )
    monkeypatch.setattr(screener, "read_screener_inputs", lambda *_: ({}, {}, None))
    request = {"market": market}
    path = "/market/screener"
    first = authenticated_api_client.post(path, json=request)
    assert first.status_code == 200
    pinned = {**request, "snapshot_id": first.json()["snapshot_id"]}
    monkeypatch.setattr(archive, "generation", archive.generation + 1)
    assert authenticated_api_client.post(path, json=pinned).status_code == 200
    monkeypatch.setattr(market_providers, "rights", MarketRights())
    monkeypatch.setattr(archive, "rights", market_providers.rights)
    assert authenticated_api_client.post(path, json=pinned).status_code == 409
    assert authenticated_api_client.post(path, json=request).status_code == 503
    assert catalog.await_count == int(market == "Kripto")


def test_tracker_denies_revoked_bist_cut_before_renewing_lease(
    authenticated_api_client, monkeypatch
):
    import api.main as api_main
    from infrastructure.providers.market_registry import market_providers
    from infrastructure.providers.market_rights import MarketRights

    archive = market_providers.bist_archive
    monkeypatch.setattr(api_main.app.state, "bist_archive", archive, raising=False)
    monkeypatch.setattr(api_main.app.state, "bist_cached_history", None, raising=False)
    lease = Mock(return_value={"rows": {}})
    monkeypatch.setattr(
        advanced_alarm_market_data,
        "get_advanced_market_data",
        lambda: SimpleNamespace(custom=SimpleNamespace(tracker_snapshot=lease)),
    )
    request = {
        "market": "BIST",
        "view": "test-bist-locked-pages",
        "symbols": ["THYAO"],
        "periods": ["1D"],
        "selection": {"size": 10},
        "mode": "closed",
    }
    path = "/market/rsi-tracker"
    first = authenticated_api_client.post(path, json=request)
    assert first.status_code == 200
    pinned = {**request, "snapshot_id": first.json()["snapshot_id"]}
    monkeypatch.setattr(archive, "rights", MarketRights())
    assert authenticated_api_client.post(path, json=pinned).status_code == 409
    assert lease.call_count == 1
