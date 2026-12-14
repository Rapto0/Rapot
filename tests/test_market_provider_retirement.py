import importlib.util
from types import SimpleNamespace

import pytest

from api import main
from application.services import advanced_alarm_market_data
from application.services.custom_indicator_data import CustomIndicatorData
from infrastructure.repositories import research_workspace_repository


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/borsapy/catalog"),
        ("POST", "/borsapy/connection"),
        ("GET", "/borsapy/candles/THYAO"),
        ("GET", "/borsapy/stream"),
        ("GET", "/borsapy/market/status"),
        ("POST", "/borsapy/market/rsi-tracker"),
    ],
)
def test_retired_provider_routes_are_absent(authenticated_api_client, method, path):
    assert authenticated_api_client.request(method, path).status_code == 404
    assert importlib.util.find_spec("borsapy") is None


def test_unconfigured_market_keeps_binance_and_never_uses_bist_fallback(
    authenticated_api_client, monkeypatch
):
    def unexpected_provider(*args, **kwargs):
        pytest.fail("BIST used a fallback provider")

    def metrics(symbols):
        assert symbols == ["BTCUSDT"]
        return {"BTCUSDT": {"latest_price": 12.0, "change_pct": 5.0, "source": "binance_24h"}}

    monkeypatch.setattr(main, "_get_market_data_provider", unexpected_provider)
    monkeypatch.setattr(main, "_fetch_binance_24h_metrics", metrics)
    client = authenticated_api_client
    assert client.get("/candles/THYAO").status_code == 503
    assert client.get("/market/indices", params={"symbol": "XU100.IS"}).json() == []
    assert client.get("/calendar").json()["source"] == "official_schedule"
    assert client.get("/market/metrics", params={"key": "BIST:THYAO"}).json() == {}
    response = client.get(
        "/market/metrics", params=[("key", "BIST:THYAO"), ("key", "Kripto:BTCUSDT")]
    )
    assert response.status_code == 200
    assert set(response.json()) == {"Kripto:BTCUSDT"}
    assert response.json()["Kripto:BTCUSDT"]["latest_price"] == 12.0


def test_tracker_has_no_live_value_and_archived_research_stays_private(
    authenticated_api_client, regular_api_client, monkeypatch
):
    custom = CustomIndicatorData()
    monkeypatch.setattr(
        advanced_alarm_market_data,
        "get_advanced_market_data",
        lambda: SimpleNamespace(custom=custom),
    )
    client = authenticated_api_client
    row = {
        "view": "retired-provider-1234",
        "market": "BIST",
        "symbols": ["THYAO"],
        "periods": ["1D"],
    }
    response = client.post("/market/rsi-tracker", json=row)
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "private, no-store"
    assert response.json()["source"] is None
    assert response.json()["rows"]["THYAO"]["cells"]["1D"]["status"] == "paused"
    assert regular_api_client.post("/market/rsi-tracker", json=row).status_code == 403

    stored = research_workspace_repository.save_workspace(
        "admin", {"name": "Korunan", "operation": "search", "params": {"query": "THY"}}
    )
    research_workspace_repository.save_workspace(
        "another", {"name": "Other", "operation": "search", "params": {}}
    )
    assert client.get("/research/saved").json() == [stored]
    assert regular_api_client.get("/research/saved").status_code == 403
    assert client.post("/research/saved", json=stored).status_code == 422
