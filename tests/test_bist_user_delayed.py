import json
import sqlite3
import zipfile
import zlib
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


@pytest.mark.parametrize("ratio", [0.5, 1 / 3.5, 0.95])
def test_scale_change_requires_five_consistent_overlaps(ratio):
    history = [bar(f"2026-12-{i:02}", 100 + i) for i in range(1, 8)]
    recent = [bar(f"2026-12-{i:02}", (100 + i) * ratio) for i in range(3, 9)]
    metadata = {}
    result = join_history(history, recent, metadata=metadata)
    assert metadata["adjustment_factor"] == pytest.approx(ratio)
    assert len(result) == 8 and result[0]["close"] == pytest.approx(101 * ratio)
    assert history[0]["close"] == 101
    assert join_history(history, recent[1:]) == history
    recent[2]["close"] *= 2
    assert join_history(history, recent) == history


def test_session_poll_304_does_not_rewrite_or_publish_early(tmp_path, monkeypatch):
    cache = BistArchive(tmp_path / "db")
    cache.session_bootstrap = False
    cache.session_etag = "tag"
    calls = []

    def unchanged(folder, revision, etag, **kwargs):
        calls.append(etag)
        return None, etag

    monkeypatch.setattr(bist_delayed, "download", unchanged)
    for elapsed in (0, 59, 60):
        monkeypatch.setattr(
            bist_delayed.time, "time", lambda elapsed=elapsed: OPEN + 1800 + elapsed
        )
        cache.update_sessions()
    assert calls == ["tag", "tag"] and not cache.session_path.exists()
    assert len(next(bist_delayed.validated(wire(), {"DOAS"}, OPEN + 37 * 60))[1]) == 1


def test_strategy_uses_archive_groups_without_making_up_volume(tmp_path, monkeypatch):
    import pandas as pd

    from data_loader import resample_bist_data
    from infrastructure.providers.market_registry import market_providers
    from strategy_inspector import _load_market_data

    archive = BistArchive(tmp_path / "cache")
    rows = [
        bar(day, price)
        for price, day in enumerate(("2025-12-31", "2026-01-02", "2026-01-05", "2026-01-06"), 10)
    ]
    rows[1]["volume"] = 123
    archive.records = {"DOAS": {"date": rows[-1]["time"]}}
    archive.daily = lambda _: rows
    monkeypatch.setattr(market_providers, "bist_archive", archive)
    _, _, frame = _load_market_data("DOAS.IS", "BIST")
    for code, period in [("2d", "2D"), ("2wk", "2W"), ("3wk", "3W")]:
        result = resample_bist_data(frame, code)
        expected = _groups(rows, period, include_partial=True)
        assert list(result.Close) == [bar["close"] for bar in expected]
        assert list(result.index.strftime("%Y-%m-%d")) == [bar["time"] for bar in expected]
        assert all(
            pd.isna(v) if bar["volume"] is None else bar["volume"] == v
            for v, bar in zip(result.Volume, expected, strict=True)
        )


def test_split_morning_rescales_archive_without_new_closed_day_and_guards_unverified_open(
    tmp_path,
):
    from infrastructure.providers.bist_archive import project

    archive = BistArchive(tmp_path / "cache.sqlite3")
    dates = [
        "2026-12-17",
        "2026-12-18",
        "2026-12-21",
        "2026-12-22",
        "2026-12-23",
        "2026-12-24",
        "2026-12-25",
    ]
    daily_rows = [bar(d, 200.0 + i * 2.0) for i, d in enumerate(dates)]
    monday_open = int(datetime(2026, 12, 28, 7, 0, tzinfo=UTC).timestamp())
    now = monday_open + 2100
    summary = project(daily_rows, monday_open - 86400)
    with closing(sqlite3.connect(archive.path)) as db, db:
        db.execute("CREATE TABLE records(symbol TEXT PRIMARY KEY,summary TEXT,bars BLOB)")
        db.execute("CREATE TABLE meta(etag TEXT)")
        db.execute("INSERT INTO meta VALUES('seed')")
        db.execute(
            "INSERT INTO records VALUES(?,?,?)",
            ("DOAS", json.dumps(summary), zlib.compress(json.dumps(daily_rows).encode())),
        )
    archive.load()

    # Case B first: Intraday split open (-50%) arrives before daily "d" rescales.
    unscaled_d = [
        [
            int(datetime.fromisoformat(r["time"]).replace(tzinfo=UTC).timestamp()),
            200,
            215,
            199,
            r["close"],
        ]
        for r in daily_rows[-5:]
    ]
    unverified_wire = (
        bist_delayed.PREFIX
        + json.dumps(
            {"DOAS.IS": {"d": unscaled_d, "i": [[monday_open, 106, 108, 105, 107]]}},
            separators=(",", ":"),
        )
        + ";"
    )
    archive.install_sessions(
        bist_delayed.validated(unverified_wire, {"DOAS"}, now), now, delayed=True
    )
    assert archive.developing(["DOAS"], ["1D"], now) == {}
    quote = archive.quotes(["DOAS.IS"], now)[0]
    assert quote["regularMarketChangePercent"] is None
    assert "ölçek doğrulanmadı" in quote["message"]
    snap = {"observed_at": now, "rows": {"DOAS": {"cells": {"1D": {"value": None}}}}}
    archive.enrich(snap)
    assert snap["rows"]["DOAS"]["adjustment_unverified"] is True
    assert snap["rows"]["DOAS"]["change_pct"] is None

    # Case A: "d" retroactively rescales last 5 sessions by 0.5 + today's witness bar (additions == []).
    scaled_d = [
        [
            int(datetime.fromisoformat(r["time"]).replace(tzinfo=UTC).timestamp()),
            r["open"] * 0.5,
            r["high"] * 0.5,
            r["low"] * 0.5,
            r["close"] * 0.5,
        ]
        for r in daily_rows[-5:]
    ] + [[int(datetime(2026, 12, 28, tzinfo=UTC).timestamp()), 106.0, 108.0, 105.0, 107.0]]
    verified_wire = (
        bist_delayed.PREFIX
        + json.dumps(
            {"DOAS.IS": {"d": scaled_d, "i": [[monday_open, 106, 108, 105, 107]]}},
            separators=(",", ":"),
        )
        + ";"
    )
    tails = {}
    adjustments = {}
    warnings = set()
    list(
        bist_delayed.validated(
            verified_wire,
            {"DOAS"},
            now,
            prior=archive.records,
            tails=tails,
            history=archive.daily,
            adjustments=adjustments,
            warnings=warnings,
        )
    )
    assert tails == {"DOAS": []} and adjustments["DOAS"] == pytest.approx(0.5)
    assert not warnings
    archive.extend_daily(
        {"DOAS": ("2026-12-25", [], adjustments["DOAS"], archive.records["DOAS"]["data_epoch"])},
        now,
    )
    assert archive.records["DOAS"]["last_price"]["value"] == pytest.approx(106.0)
    assert archive.records["DOAS"]["adjustment_factor"] == pytest.approx(0.5)
    verified_quote = archive.quotes(["DOAS.IS"], now)[0]
    assert verified_quote["regularMarketChangePercent"] == pytest.approx((107 / 106 - 1) * 100)
    assert "ölçek doğrulanmadı" not in verified_quote["message"]


def test_overlap_factor_tolerates_minor_rounding_and_rejects_split_cliff():
    from infrastructure.providers.bist_user_history import overlap_factor

    prev = [bar(f"2026-12-{d:02d}", 100.0) for d in (14, 15, 16, 17, 18)]
    # 15 bps rounding noise on the last overlap must NOT freeze the symbol.
    jitter = [bar(f"2026-12-{d:02d}", 100.0 if d < 18 else 100.15) for d in (14, 15, 16, 17, 18)]
    assert overlap_factor(prev, jitter) == 1.0

    # An unadjusted pre-split cliff ([200,200,200,200,100] vs [100,100,100,100,100]) must NOT return 1.0.
    unsplit_cliff = [
        bar(f"2026-12-{d:02d}", 200.0 if d < 18 else 100.0) for d in (14, 15, 16, 17, 18)
    ]
    rescaled = [bar(f"2026-12-{d:02d}", 100.0) for d in (14, 15, 16, 17, 18)]
    assert overlap_factor(unsplit_cliff, rescaled) is None


def test_daily_tail_skips_single_halted_session_instead_of_freezing():
    # Base is 2026-12-24; 2026-12-25 had a trading halt (missing in "d"); 2026-12-28 & 2026-12-29 traded.
    def ts(iso):
        return int(datetime.fromisoformat(iso).replace(tzinfo=UTC).timestamp())

    data = {
        "d": [
            [ts("2026-12-24"), 100, 102, 99, 100],
            [ts("2026-12-28"), 98, 101, 97, 99],
            [ts("2026-12-29"), 99, 103, 98, 102],
        ]
    }
    prior = {"date": "2026-12-24", "last_price": {"value": 100.0}}
    now = int(datetime(2026, 12, 29, 16, 0, tzinfo=UTC).timestamp())
    tail = bist_delayed.daily_tail(data, prior, now)
    assert [r["time"] for r in tail] == ["2026-12-28"]


def test_split_and_dividend_rescale_intraday_sessions_idempotently_and_guard_after_hours(tmp_path):
    from datetime import timedelta

    from infrastructure.providers.bist_archive import project

    archive = BistArchive(tmp_path / "cache.sqlite3")
    dates = [
        "2026-12-17",
        "2026-12-18",
        "2026-12-21",
        "2026-12-22",
        "2026-12-23",
        "2026-12-24",
        "2026-12-25",
    ]
    daily_rows = [{**bar(d, 200.0 + i * 2.0), "volume": 1000.0} for i, d in enumerate(dates)]
    monday_open = int(datetime(2026, 12, 28, 7, 0, tzinfo=UTC).timestamp())
    now = monday_open + 2100
    summary = project(daily_rows, monday_open - 86400)
    with closing(sqlite3.connect(archive.path)) as db, db:
        db.execute("CREATE TABLE records(symbol TEXT PRIMARY KEY,summary TEXT,bars BLOB)")
        db.execute("CREATE TABLE meta(etag TEXT)")
        db.execute("INSERT INTO meta VALUES('seed')")
        db.execute(
            "INSERT INTO records VALUES(?,?,?)",
            ("DOAS", json.dumps(summary), zlib.compress(json.dumps(daily_rows).encode())),
        )
    archive.load()

    # Seed pre-split 15m bars for 2026-12-25 at ~212 TL (with volume=500) + post-split Dec 28 at ~106 TL.
    dec25_start = datetime(2026, 12, 25, 7, 0, tzinfo=UTC)
    pre_split_15m = [
        [
            (dec25_start + timedelta(minutes=15 * i)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            212.0,
            213.0,
            211.0,
            212.0,
            500.0,
        ]
        for i in range(16)
    ]
    post_split_dec28 = [["2026-12-28T07:00:00Z", 106.0, 107.0, 105.0, 106.5, None]]
    archive.install_sessions([("DOAS", pre_split_15m + post_split_dec28)], now, delayed=True)

    # After-hours / unverified guard: adjustment_warnings must exclude symbol from current()/ranking().
    archive.adjustment_warnings.add("DOAS")
    after_hours = int(datetime(2026, 12, 25, 19, 0, tzinfo=UTC).timestamp())
    assert archive.ranking(["1D"], after_hours) == {}

    # Verified 0.5 split in extend_daily rescales BOTH daily bars (volume doubled) AND Dec 25 15m bars (no cliff!).
    archive.extend_daily(
        {"DOAS": ("2026-12-25", [], 0.5, archive.records["DOAS"]["data_epoch"])},
        now,
    )
    assert "DOAS" not in archive.adjustment_warnings
    scaled_daily = archive.daily("DOAS")
    assert scaled_daily[-1]["close"] == pytest.approx(106.0)
    assert scaled_daily[-1]["volume"] == pytest.approx(2000.0)
    rescaled_15m = json.loads(zlib.decompress(archive.intraday["DOAS"]["packed"]))
    assert rescaled_15m[0][4] == pytest.approx(106.0)
    assert rescaled_15m[0][5] == pytest.approx(1000.0)
    assert rescaled_15m[-1][4] == pytest.approx(106.5)

    # Idempotence check: calling _rescale_intraday again with already-matching adjustment_factor must NOT double-scale!
    archive._rescale_intraday({"DOAS": ("2026-12-25", 0.5)}, now)
    still_15m = json.loads(zlib.decompress(archive.intraday["DOAS"]["packed"]))
    assert still_15m[0][4] == pytest.approx(106.0)

    # Direct intraday merge rescaling: overlapping 15m bars at 0.95 (5% dividend) rescale older bars cleanly!
    older = [
        [
            (dec25_start + timedelta(minutes=15 * i)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            100.0,
            101.0,
            99.0,
            100.0,
            200.0,
        ]
        for i in range(10)
    ]
    div_incoming = [
        [
            (dec25_start + timedelta(minutes=15 * i)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            95.0,
            95.95,
            94.05,
            95.0,
            None,
        ]
        for i in range(5, 10)
    ]
    merged = bist_delayed.merge(older, div_incoming)
    assert merged[0][4] == pytest.approx(95.0)
    assert merged[0][5] == pytest.approx(200.0 / 0.95)
    assert merged[9][4] == pytest.approx(95.0)
