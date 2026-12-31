"""Market clock, policy, versions and replay invariants. Only synthetic OHLC."""

import gzip
import json
from datetime import UTC, date, datetime, timedelta
from unittest.mock import Mock

import pytest

from application.services.bist_screener import archive_readings
from application.services.market_observation import bist_times, crypto_times
from infrastructure.market_metrics import market_metrics
from infrastructure.providers import bist_delayed
from infrastructure.providers.bist_archive import BistArchive, _groups, project
from infrastructure.providers.bist_daily import last_day_for_history
from infrastructure.providers.bist_intraday_archive import (
    PERIODS,
    _completed_closes,
    _parse,
    aggregate,
)
from infrastructure.providers.exchange_calendar import ISTANBUL, bist_close, bist_fresh
from infrastructure.providers.market_registry import market_providers
from infrastructure.providers.market_rights import MarketRights


def at(day, clock="10:00"):
    return int(datetime.fromisoformat(f"{day}T{clock}+03:00").timestamp())


def grant(source, *purposes, channel="rapot"):
    return {
        "source": source,
        "purposes": list(purposes),
        "evidence": "fixture:1",
        "from": "2026-01-01T00:00:00Z",
        "until": "2027-01-01T00:00:00Z",
        "channel": channel,
        "retention_days": 10,
        "market": "BIST",
        "fields": "ohlcv",
        "audience": "private",
    }


def row(day, price):
    return {"time": day, "open": price, "low": price, "high": price, "close": price, "volume": None}


def wire(opening, count=1, price=100):
    rows = [[opening + 900 * i, price, price, price, price] for i in range(count)]
    return bist_delayed.PREFIX + json.dumps({"THYAO.IS": {"i": rows}}, separators=(",", ":")) + ";"


@pytest.mark.parametrize(
    "policy", ["", "{}", "[{}]", "invalid", json.dumps([grant("pano", "display")])]
)
def test_missing_rights_block_acquisition_persistence_and_delivery(policy, tmp_path, monkeypatch):
    now = at("2026-12-29", "10:30")
    monkeypatch.setattr("time.time", lambda: now)
    denied = Mock(side_effect=AssertionError("unexpected request"))
    monkeypatch.setattr("httpx.stream", denied)
    monkeypatch.setattr("httpx.Client", denied)
    archive = BistArchive(tmp_path / "db", rights=MarketRights(policy))
    archive.update(None)
    archive.update_sessions()
    archive.install_sessions(
        bist_delayed.validated(wire(now - 1800), {"THYAO"}, now), now, delayed=True
    )
    assert not archive.intraday and not archive.permits("delivery")
    assert not archive.session_path.exists() and not archive.path.exists()
    denied.assert_not_called()


def test_strategy_does_not_open_crypto_cache_without_acquisition(monkeypatch):
    import sys

    from strategy_inspector import _load_market_data

    monkeypatch.setattr("time.time", lambda: at("2026-12-29"))
    policy = dict(grant("binance", "display", "derive", "store"), market="Kripto")
    monkeypatch.setattr(market_providers, "rights", MarketRights(json.dumps([policy])))
    monkeypatch.setitem(sys.modules, "price_cache", None)
    assert _load_market_data("BTCUSDT", "Kripto") == ("BTCUSDT", "Kripto", None)


def test_expiry_channel_and_mixed_rights(monkeypatch):
    now = at("2026-10-28")
    monkeypatch.setattr("time.time", lambda: now)
    policy = [
        grant("pano", "derive", "alarm", "combine", "display", "delivery"),
        grant("labyrinth", "derive", "alarm", "display"),
    ]
    rights = MarketRights(json.dumps(policy))
    assert rights.allows(["pano"], "derive", "alarm")
    assert not rights.allows(["pano"], "delivery")
    assert not rights.allows(["pano", "labyrinth"], "display")
    assert not rights.allows(["pano"], "display", received=now - 864000)
    policy += [grant("labyrinth", "combine"), grant("pano", "delivery", channel="telegram")]
    rights = MarketRights(json.dumps(policy))
    assert rights.allows(["pano", "labyrinth"], "display")
    assert rights.allows(["pano"], "delivery")
    now = at("2027-01-01")
    assert not rights.allows(["pano"], "delivery")


def test_pending_304_final_byte_and_revision(tmp_path, monkeypatch):
    opening = at("2026-12-29")
    now = opening + 1799
    monkeypatch.setattr("time.time", lambda: now)
    policy = [grant("pano", "acquire", "store", "derive", "display")]
    archive = BistArchive(tmp_path / "db", rights=MarketRights(json.dumps(policy)))
    archive.session_bootstrap = False

    def download(*args, metadata):
        metadata.update(headers_at=now - 2, received=now)
        return (wire(opening) if now < opening + 1800 else None), "fixture"

    monkeypatch.setattr(bist_delayed, "download", download)
    archive.refresh_feed("main", now - 10)
    assert not archive.intraday and len(archive.pending_bars) == 1
    now += 1
    archive.update_sessions()
    item = archive.intraday["THYAO"]
    assert item["received_complete"] == now - 1
    assert item["eligible"] == item["received"] == now
    assert item["inputs"] == ["pano"] and item["revision"] == 0
    assert archive.active("THYAO", now) and not archive.permits("alarm")
    assert archive.active("THYAO", now + 2701) is None
    original = archive.generation
    for price in (100, 101):
        archive.install_sessions(
            bist_delayed.validated(wire(opening, price=price), {"THYAO"}, now), now, delayed=True
        )
    assert archive.generation == original + 1
    updated = archive.intraday["THYAO"]
    assert updated["data_epoch"] != item["data_epoch"] and updated["revision"] == 1
    stats = market_metrics()["stages"]
    assert "THYAO" not in str(stats) and stats["bist.pending.release"]["items"] >= 1
    assert stats["bist.feed.unchanged"]["calls"] >= 1
    before = archive.session_path.read_bytes()
    denied = BistArchive(tmp_path / "db", rights=MarketRights())
    denied.load_sessions()
    denied.update_sessions()
    assert not denied.intraday and archive.session_path.read_bytes() == before


@pytest.mark.parametrize("day", ["2026-10-28", "2027-03-08", "2027-10-28"])
def test_half_day_is_ten_real_quarters_and_auction_is_separate(day):
    opening = at(day)
    now = opening + 5 * 3600
    items = [[f"{10 + i // 4}:{15 * (i % 4):02d}", 100, 101, 99, 100, 5] for i in range(12)]
    raw = gzip.compress(
        json.dumps(
            {
                "tarih": day,
                "aralik": "15m",
                "saat_dilimi": "Europe/Istanbul",
                "kaynak": "yfinance",
                "veri": {"THYAO": items},
            }
        ).encode()
    )
    rows = _parse(raw, date.fromisoformat(day), {"THYAO"})["THYAO"]
    parsed = dict(bist_delayed.validated(wire(opening, 12), {"THYAO"}, now))["THYAO"]
    assert len(rows) == len(parsed) == 10
    assert [r[0] for r in rows] == [r[0] for r in parsed]
    assert not list(bist_delayed.validated(wire(at("2026-10-29")), {"THYAO"}, at("2026-10-30")))
    assert not list(bist_delayed.validated(wire(at("2031-08-04")), {"THYAO"}, at("2031-08-05")))
    assert not aggregate(rows, "4h")
    chart = aggregate(rows, "4h", observations_only=True)
    assert chart[0]["scheduled_short"] and not chart[0].get("incomplete")
    assert bist_times(chart, "4h", {}, {}, None)["candle_end"].endswith("09:30:00+00:00")
    assert aggregate(rows[:-1], "4h", observations_only=True)[0]["incomplete"]
    assert bist_close(date.fromisoformat(day)).timestamp() == at(day, "12:40")
    assert last_day_for_history(
        None, datetime.fromtimestamp(at(day, "13:14"), ISTANBUL)
    ) < date.fromisoformat(day)
    assert last_day_for_history(
        None, datetime.fromtimestamp(at(day, "13:15"), ISTANBUL)
    ) == date.fromisoformat(day)
    for seconds, expected in [(899, False), (900, True), (3600, True), (3601, False)]:
        end = at(day, "12:30")
        assert (
            bist_fresh({"date": day, "end": end, "received": end + 900}, end + seconds) is expected
        )


def test_fixed_groups_and_no_fabricated_price_or_split_change(tmp_path):
    days = [row(f"2026-01-{n:02d}", n) for n in (2, 6, 7, 8, 9, 12)]
    groups = _groups(days, "3D", include_partial=True)
    assert [g["end"] for g in groups] == ["2026-01-06", "2026-01-09", "2026-01-12"]
    assert groups[0]["incomplete"] and groups[-1]["forming"]
    assert project(days, 0)["history_gap"] == "2026-01-06"
    now = at("2026-12-29", "10:30")
    archive = BistArchive(tmp_path / "db")
    archive.records["THYAO"] = project([row("2026-12-28", 100)], now - 86400)
    archive.install_sessions(
        bist_delayed.validated(wire(now - 1800, price=50), {"THYAO"}, now), now, delayed=True
    )
    assert archive.quotes(["THYAO"], now)[0]["regularMarketChangePercent"] is None
    assert set(archive_readings(archive, ["THYAO"], [], now)["THYAO"]) == {"price"}
    archive.records["THYAO"] = project([row("2026-12-28", 50)], now - 86400)
    archive.records["THYAO"]["adjustment_factor"] = 0.5
    assert archive_readings(archive, ["THYAO"], [], now)["THYAO"]["change_pct"].value == 0


def test_projection_matches_reference_for_every_missing_slot():
    start = datetime(2026, 10, 27, 7, tzinfo=UTC)
    rows = [
        [(start + timedelta(days=d, minutes=i * 15)).isoformat(), 99, 120, 90, 100 + i % 15, None]
        for d in (0, 1)
        for i in range(32)
    ]
    for removed in range(0, 33):
        sample = rows[:removed] + rows[removed + 1 :]
        for period, width, prices, last in _completed_closes(sample):
            expected = aggregate(sample, period)
            assert width == PERIODS[period]
            assert prices == [r["close"] for r in expected]
            assert not prices or last == datetime.fromisoformat(expected[-1]["time"])


def test_revision_rejects_old_chart_pages(tmp_path, authenticated_api_client, monkeypatch):
    archive = BistArchive(tmp_path / "db")
    bars = [row("2026-12-28", 99), row("2026-12-29", 100)]
    archive.records["THYAO"] = project(bars, at("2026-12-30"))
    monkeypatch.setattr(archive, "daily", lambda s: bars.copy())
    monkeypatch.setattr(market_providers, "bist_archive", archive)
    path = "/candles/THYAO?market_type=BIST&timeframe=1d&limit=1"
    first = authenticated_api_client.get(path).json()
    assert first["provider_time"] == first["candle_end"] == "2026-12-29T15:10:00+00:00"
    older = path + "&before=1798502400000&data_version=" + first["data_version"]
    assert authenticated_api_client.get(older).status_code == 200
    archive.records["THYAO"]["data_epoch"] = "changed"
    assert authenticated_api_client.get(older).status_code == 409


def test_derived_crypto_observation_distinguishes_base_and_group():
    bar = {
        "time": "2026-12-01",
        "last_base_open_ms": int(datetime(2026, 12, 1, tzinfo=UTC).timestamp() * 1000),
    }
    observation = crypto_times(
        {"timeframe": "2d", "candles": [bar]}, datetime(2026, 12, 2, tzinfo=UTC)
    )
    assert bar["last_base_closed"] and observation["forming"]
    assert observation["provider_time"] is None
    assert observation["candle_end"] == "2026-12-03T00:00:00+00:00"


def test_rest_history_token_tracks_closed_revisions_and_ignores_developing_ticks():
    from application.services.market_observation import RestHistoryVersions

    views = RestHistoryVersions()
    data = {
        "symbol": "BTCUSDT",
        "source": "binance",
        "timeframe": "1d",
        "candles": [row("2026-01-03", 101), row("2026-01-04", 102)],
        "forming": True,
    }
    token = views.observe(b"one", data, None, 500, None)
    data["candles"][-1]["close"] = 103
    assert token and views.observe(b"one", data, None, 500, None) == token
    prior = {**data, "forming": False, "candles": [row("2026-01-02", 100)]}
    assert views.observe(b"one", prior, 123, 500, token) == token
    assert views.observe(b"two", prior, 123, 500, token) is None
    prior["candles"][0]["close"] = 89
    assert views.observe(b"one", prior, 123, 500, token) is None


@pytest.mark.parametrize("name,length", [("htf_rsi_score", 15), ("rsi_snapshot", 14)])
def test_first_live_seed_is_explained_and_does_not_commit_open_candle_twice(name, length):
    from application.services.custom_indicators.catalog import compile_live, evaluate
    from application.services.custom_indicators.core import Bar

    config = (
        {f"en{i}": False for i in range(2, 11)}
        if name == "rsi_snapshot"
        else {f"en_{tf}": False for tf in ("2d", "3d", "4d", "5d", "6d", "1w", "2w", "3w", "1m")}
    )
    bars = tuple(
        Bar((i + 1) * 86400, (i + 2) * 86400, 100, 130, 90, 100 + i % 4, i < length - 1)
        for i in range(length)
    )
    stamp = bars[-1].time + 3600
    inputs = {"1D": bars}
    replay = evaluate(name, config, bars, inputs, as_of=stamp)[-1]
    assert replay["rows"][0]["reason"] == "confirmed_seed_required"
    evaluator = compile_live(name, config, inputs)
    result = evaluator.evaluate(price=101, as_of=stamp)
    assert result["rows"][0]["warmup_reason"] == "open_completes_first_seed"
    evaluator.evaluate(price=99, as_of=stamp + 1)
    current = evaluator.evaluate(price=101, as_of=stamp + 2)
    assert result["rows"][0]["rsi"] == current["rows"][0]["rsi"]


def test_private_seed_updates_do_not_refresh_visible_snapshots(tmp_path):
    archive = BistArchive(tmp_path / "db")
    archive.records = {"THYAO": {"data_epoch": "one"}}
    state = archive.market_generation, archive.generation
    archive.stage_study("THYAO", "one", "daily", "numerical")
    archive.flush_studies()
    assert archive.records["THYAO"]["study_seeds"]["daily"] == "numerical"
    assert (archive.market_generation, archive.generation) == state
