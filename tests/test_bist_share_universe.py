"""Dated pay membership is distinct from explicit instruments and issuer research."""

from types import SimpleNamespace

import pytest

from application.services import bist_share_universe as registry
from application.services.advanced_alarm_data_provider import NativeMarketProvider
from application.services.advanced_alarm_market_data import AdvancedMarketData
from bist_service import BISTDataService
from tests.test_advanced_alarm_market_data import MemoryCache, rule


def test_packaged_registry_has_exact_partition_and_dated_provenance():
    snapshot = registry.share_universe(equities_only=True)
    assert len(snapshot.symbols) == len(set(snapshot.symbols)) == 631
    assert len(snapshot.separated) == 174
    assert not set(snapshot.symbols).intersection(symbol for symbol, _ in snapshot.separated)
    metadata = snapshot.metadata()
    assert metadata["audit_as_of"] == "2026-10-12"
    assert metadata["official_corroborated_at"] == "2026-10-14T07:19:45.376269+00:00"
    assert metadata["separated_candidate_classifications"] == {
        "KAP alternatif kurum kodu": 12,
        "Borçlanma aracı ihraççısı": 124,
        "Yapılandırılmış ürün ihraççısı": 4,
        "Gayrimenkul sertifikası": 1,
        "Emtia sertifikası ihraççısı": 1,
        "Hisse kodu eşleşmesi yok": 32,
    }
    assert metadata["equity_membership_verified"] is True
    assert metadata["provider_resolution_verified"] is False
    assert metadata["live_trading_status_verified"] is False
    assert metadata["future_membership_guaranteed"] is False
    assert metadata["automatic_refresh"] is False
    metadata["separated_candidate_classifications"].clear()
    assert snapshot.metadata()["separated_candidate_classifications"]


def test_changed_or_missing_registry_cannot_fall_back_to_issuers(monkeypatch, tmp_path):
    path = tmp_path / "snapshot.json"
    with monkeypatch.context() as patch:
        patch.setattr(registry, "SNAPSHOT_PATH", path)
        registry.share_universe.cache_clear()
        with pytest.raises(FileNotFoundError):
            registry.share_universe()
        path.write_text('{"symbols": ["ACP"]}', encoding="utf-8")
        with pytest.raises(ValueError, match="özeti eşleşmiyor"):
            registry.share_universe()
    registry.share_universe.cache_clear()
    assert len(registry.share_universe().symbols) == 632


def test_catalog_adds_certificate_without_changing_equity_alarm_universe(authenticated_api_client):
    catalog = registry.share_universe()
    equities = registry.share_universe(equities_only=True)
    assert catalog.symbols == (*equities.symbols, "DMLKT")
    assert len(catalog.symbols) == len(set(catalog.symbols)) == 632
    assert len(catalog.separated) == 173
    assert not set(catalog.symbols).intersection(dict(catalog.separated))
    assert BISTDataService()._symbols == list(catalog.symbols)
    response = authenticated_api_client.get("/symbols/bist")
    assert response.status_code == 200
    result = response.json()
    assert result["count"] == 632 and result["symbols"] == list(catalog.symbols)
    assert result["meta"]["equity_membership_verified"] is False
    assert result["meta"]["verified_equity_count"] == 631
    assert result["meta"]["catalog_additions"] == {"DMLKT": "Gayrimenkul sertifikası"}
    assert result["meta"]["catalog_additions_as_of"] == "2026-12-27"
    provider = NativeMarketProvider()
    first = provider.universe()
    assert first == list(equities.symbols)
    first.clear()
    assert len(provider.universe()) == 631


def test_user_certificate_chart_reads_archive_without_unlocking_other_issuers(
    authenticated_api_client, monkeypatch, tmp_path
):
    from infrastructure.providers.bist_archive import ARCHIVE, BistArchive
    from infrastructure.providers.market_registry import market_providers

    archive = BistArchive(tmp_path / "cache.sqlite")
    archive.records = {"DMLKT": {"last_price": {"source": ARCHIVE}}}
    bar = {"time": "2026-12-01", "open": 7, "high": 8, "low": 6, "close": 7.5, "volume": None}
    monkeypatch.setattr(archive, "daily", lambda symbol: [bar] if symbol == "DMLKT" else [])
    monkeypatch.setattr(market_providers, "bist_history", None)
    monkeypatch.setattr(market_providers, "bist_archive", archive)
    request = authenticated_api_client.get("/candles/dmlkt?timeframe=1d&market_type=BIST")
    assert request.status_code == 200
    assert request.json()["candles"] == [bar]
    assert authenticated_api_client.get("/candles/ACP?market_type=BIST").status_code == 422


def test_old_candidate_cache_is_filtered_without_restricting_explicit_mixed_rules(tmp_path):
    snapshot = registry.share_universe(equities_only=True)
    provider = NativeMarketProvider()
    settings = SimpleNamespace(
        database_path=str(tmp_path / "main.sqlite3"),
        advanced_alarm_cache_path=None,
        advanced_alarm_market_enabled=True,
        advanced_alarm_all_bist_enabled=True,
        advanced_alarm_max_symbols=2000,
        advanced_alarm_history_workers=1,
        advanced_alarm_quote_stale_seconds=120,
    )
    hub = AdvancedMarketData(settings, provider=provider, cache=MemoryCache(), clock=lambda: 100)
    cached = [*snapshot.symbols, *(symbol for symbol, _ in snapshot.separated)]
    assert len(cached) == 805
    hub._set_universe(cached)
    selected = {
        **rule(),
        "symbols": [
            {"market_type": "BIST", "symbol": "ACP"},
            {"market_type": "Kripto", "symbol": "BTCUSDT"},
        ],
    }
    hub.configure([selected, {**rule(), "id": 2, "scope": "all_bist", "symbols": []}])
    assert hub.symbol_count(2) == 631
    assert {row["symbol"] for row in hub.symbols(2)} == set(snapshot.symbols)
    assert hub.symbols(1) == tuple(selected["symbols"])
    assert hub._explicit_bist == {"ACP"} and hub._crypto == {"BTCUSDT"}
    proof = hub.coverage()
    assert proof["universe"]["candidate_count"] == 631
    assert proof["universe"]["separated_candidate_count"] == 174
    assert proof["universe"]["equity_membership_verified"] is True
    assert proof["universe"]["universe_complete"] is True
    status = hub.status()
    assert status["universe_as_of"] == "2026-10-12"
    assert status["universe_source"] == "kap_verified_share_snapshot"
    assert status["universe_source_count"] == status["universe_count"] == 631
    assert status["universe_equity_membership_verified"] is True
    extra = next(row for row in proof["rows"] if row["symbol"] == "ACP")
    assert extra["explicit"] and not extra["candidate"]
