import json
import sqlite3
import zipfile
from contextlib import closing
from datetime import UTC, date, datetime

import pytest

from infrastructure.providers import bist_delayed
from infrastructure.providers.bist_archive import BistArchive, _groups
from infrastructure.providers.bist_user_history import build_seed, join_history, read_bars


def bar(stamp, price):
    return {
        "time": stamp,
        "open": price,
        "high": price,
        "low": price,
        "close": price,
        "volume": None,
    }


def test_user_zip_is_local_ohlc_only_and_authoritative(tmp_path):
    archive = tmp_path / "daily.zip"
    body = "time,open,high,low,close,RSI_1D,RAPT_VOLUME\n2026-12-01,11,13,9,12,88,\n2026-12-02,14,15,10,15,99,\n"
    with zipfile.ZipFile(archive, "w") as z:
        for s in ["DOAS", "OTHER"]:
            z.writestr(f"BISTMIXED_{s}, 1D.csv", body)
    target = tmp_path / "owner.sqlite3"
    assert build_seed(archive, target, {"DOAS"}, date(2026, 12, 25)) == {"DOAS": 2}
    with closing(sqlite3.connect(target)) as db:
        owned = read_bars(db, "DOAS")
        assert not read_bars(db, "OTHER")
    assert owned[-1]["volume"] is None and "RSI_1D" not in owned[0]
    joined = join_history(
        owned, [bar("2026-12-01", 11), bar("2026-12-02", 15), bar("2026-12-03", 14)]
    )
    assert [r["close"] for r in joined] == [12, 15, 14]
    assert join_history(owned, [bar("2026-12-02", 4), bar("2026-12-03", 5)]) == owned
    assert join_history(owned, [bar("2026-12-04", 5)], joined) == joined


def test_session_groups_restart_by_year_and_week_of_first_monday():
    days = [
        bar(d, i + 10)
        for i, d in enumerate(
            ["2025-12-31", "2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07"]
        )
    ]
    assert [(row["time"], row["end"]) for row in _groups(days, "3D")] == [
        ("2025-12-31", "2025-12-31"),
        ("2026-01-02", "2026-01-06"),
    ]
    assert _groups(days, "3D", include_partial=True)[-1]["close"] == 14
    assert _groups(days, "2W")[0]["end"] == "2026-01-02"
    weeks = [bar(f"2026-12-{n:02}", n) for n in (7, 11, 14, 18, 21, 25)]
    assert _groups(weeks, "2W")[-1]["end"] == "2026-12-18"
    assert _groups(weeks, "3W")[-1]["end"] == "2026-12-25"
    assert not _groups(weeks, "1M")


OPEN = int(datetime(2026, 12, 25, 7, tzinfo=UTC).timestamp())


def wire():
    entries = [[OPEN + 900 * i, 100, 105, 99, 101 + i] for i in (-1, 0, 1, 2, 3)]
    return (
        bist_delayed.PREFIX
        + json.dumps(
            {"DOAS.IS": {"i": entries, "d": [[OPEN, 1, 1, 1, 1]]}, "OTHER.IS": {"i": entries}},
            separators=(",", ":"),
        )
        + ";"
    )


def test_delay_is_from_bar_close_and_payload_is_data_only():
    assert not list(bist_delayed.validated(wire(), {"DOAS"}, OPEN + 1799))
    s, rows = next(bist_delayed.validated(wire(), {"DOAS"}, OPEN + 1800))
    assert s == "DOAS" and rows == [["2026-12-25T07:00:00Z", 100, 105, 99, 101, None]]
    with pytest.raises(ValueError):
        list(bist_delayed.validated(wire() + " alert(1)", {"DOAS"}, OPEN + 9000))
    assert bist_delayed.in_window(OPEN + 1800)
    assert not bist_delayed.in_window(OPEN + 86400 + 1800)


@pytest.mark.asyncio
async def test_delayed_chart_updates_all_periods_without_mutating_daily_closes(
    tmp_path, monkeypatch
):
    cache = BistArchive(tmp_path / "cache.db")
    cache.records = {"DOAS": {"date": "2026-12-24", "last_price": {"value": 100}}}
    daily = [bar("2026-12-24", 100)]
    monkeypatch.setattr(cache, "daily", lambda _s: daily.copy())
    for now, close in [(OPEN + 1800, 101), (OPEN + 2700, 102)]:
        monkeypatch.setattr("infrastructure.providers.bist_archive.time.time", lambda now=now: now)
        cache.install_sessions(bist_delayed.validated(wire(), {"DOAS"}, now), now, delayed=True)
        for tf in (
            "15m",
            "30m",
            "1h",
            "2h",
            "4h",
            "1d",
            "2d",
            "3d",
            "4d",
            "5d",
            "6d",
            "1wk",
            "2wk",
            "3wk",
            "1mo",
            "2mo",
        ):
            candles = await cache.candles("DOAS", tf, 200)
            assert candles[-1]["close"] == close
        quote = cache.quotes(["DOAS.IS"], now)[0]
        assert quote["regularMarketPrice"] == close
        assert quote["regularMarketDayLow"] <= close <= quote["regularMarketDayHigh"]
        assert quote["history"][-1] == close
        assert cache.records["DOAS"]["last_price"]["value"] == 100
    fresh = BistArchive(tmp_path / "cache.db")
    fresh.load_sessions()
    assert fresh.intraday["DOAS"]["today"]["close"] == 102
    assert not bist_delayed.restore(cache.session_path, OPEN + 2000)
    assert cache.intraday["DOAS"]["short"]["1h"] == 0
    assert cache.intraday["DOAS"]["short"]["30m"] == 1


@pytest.mark.asyncio
async def test_sparse_chart_does_not_fill_empty_buckets_or_seed_rsi(tmp_path, monkeypatch):
    cache = BistArchive(tmp_path / "db")
    now = OPEN + 12 * 3600
    monkeypatch.setattr("infrastructure.providers.bist_archive.time.time", lambda: now)
    cache.records = {"DOAS": {"date": "2026-12-25"}}
    rows = [
        [f"2026-12-25T{hour}:45:00Z", 10, 13, 9, x, None]
        for hour, x in [("09", 11), ("10", 12), ("14", 13)]
    ]
    cache.install_sessions([("DOAS", rows)], now, delayed=True)
    assert cache.intraday["DOAS"]["short"]["4h"] == 0
    assert not cache.intraday["DOAS"]["cells"]
    for period in ("15m", "30m", "1h", "2h", "4h"):
        assert (await cache.candles("DOAS", period, 10))[-1]["close"] == 13
    result = await cache.candles("DOAS", "4h", 10)
    assert [(r["time"], r["close"], r["incomplete"]) for r in result] == [
        ("2026-12-25T07:00:00Z", 12, True),
        ("2026-12-25T11:00:00Z", 13, True),
    ]
    assert len(await cache.candles("DOAS", "30m", 10)) == 3
    daily = [bar(f"2026-12-{d}", d) for d in (22, 23, 24, 25)]
    monkeypatch.setattr(cache, "daily", lambda s: daily.copy())
    chart = await cache.candles("DOAS", "3d", 10)
    assert chart[-1]["forming"] and chart[-1]["close"] == 25
    assert _groups(daily, "3D")[-1]["close"] == 24
