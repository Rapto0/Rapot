import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta

import pytest

from application.services.bist_share_universe import share_universe
from infrastructure.providers.bist_archive import (
    BistArchive,
    _groups,
    expected_session,
    inspect_source,
)

NOW = datetime(2026, 12, 25, 15, 30, tzinfo=UTC).timestamp()


def test_market_cutoff_weekend_and_partial_groups():
    assert expected_session(NOW - 1) == "2026-12-24"
    assert expected_session(NOW) == expected_session(NOW + 86400) == "2026-12-25"
    rows = [
        {
            "time": f"2026-12-{21 + i}",
            "open": 5,
            "high": 10 + i,
            "low": 4 - i / 2,
            "close": 6 + i,
            "volume": 10,
        }
        for i in range(5)
    ]
    assert not _groups(rows[:-1], "1W")
    assert _groups(rows, "1W") == [
        {
            "time": "2026-12-21",
            "end": "2026-12-25",
            "open": 5,
            "high": 14,
            "low": 2,
            "close": 10,
            "volume": 50,
        }
    ]
    assert len(_groups(rows, "2D")) == 2
    assert "end" not in rows[0]


def test_non_table_source_rejected(tmp_path):
    path = tmp_path / "untrusted.sqlite"
    with closing(sqlite3.connect(path)) as db:
        db.execute("CREATE VIEW daily_prices AS SELECT 1")
    with pytest.raises(ValueError, match="Missing archive table"):
        inspect_source(path)


@pytest.mark.asyncio
async def test_atomic_archive_restart_backfill_freshness_and_coverage(tmp_path, monkeypatch):
    monkeypatch.setattr("infrastructure.providers.bist_archive.historical_trades", lambda: {})
    path = tmp_path / "source.sqlite"
    symbols = list(share_universe().symbols)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute(
            "CREATE TABLE security_identifiers(security_id INTEGER,ticker TEXT,is_current INTEGER)"
        )
        db.execute(
            "CREATE TABLE daily_prices(security_id INTEGER,date TEXT,open REAL,high REAL,low REAL,close REAL,volume REAL,source TEXT,PRIMARY KEY(security_id,date))"
        )
        db.executemany("INSERT INTO security_identifiers VALUES(?,?,1)", enumerate(symbols[:600]))
        db.executemany(
            "INSERT INTO daily_prices VALUES(?,?,10,15,8,?,12,'BIST_THB')",
            (
                (i, (datetime(2026, 12, 1) + timedelta(days=n)).date().isoformat(), 9 + n % 5)
                for i in range(600)
                for n in range(23 if i == 1 else 29)
            ),
        )
    cache = BistArchive(tmp_path / "db.sqlite")
    cache.install(path, "test", NOW)
    again = BistArchive(tmp_path / "db.sqlite")
    again.load()
    assert again.etag == "test" and len(again.records) == 600
    assert len(again.ranking(["1D"], NOW)) == 599
    assert not again.ranking(["1D"], NOW + 3 * 86400)
    assert again.quotes([symbols[0] + ".IS"], NOW)[0]["state"] == "stale"
    boundary = int(datetime(2026, 12, 25, tzinfo=UTC).timestamp() * 1000)
    assert (await again.candles(symbols[0], "1d", 1, boundary))[0]["time"] == "2026-12-24"
    assert (await again.candles(symbols[0], "1d", 1))[0]["time"] == "2026-12-25"
    snapshot = {
        "observed_at": NOW,
        "rows": {
            s: {"cells": {p: {"value": None} for p in ("1D", "15m", "2M")}}
            for s in (symbols[0], symbols[1], symbols[-1])
        },
    }
    again.enrich(snapshot)
    a, b, c = snapshot["rows"].values()
    assert a["cells"]["1D"]["last"]["current"]
    assert not b["cells"]["1D"]["last"]["current"]
    assert a["cells"]["15m"]["closed_source"] == "bist_daily_only"
    assert a["cells"]["2M"]["closed_status"] == "insufficient"
    assert c["cells"]["1D"]["closed_source"] == "bist_no_trade"
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("DELETE FROM security_identifiers WHERE security_id>10")
    with pytest.raises(ValueError, match="Partial"):
        again.install(path, "partial", NOW)
    again.load()
    assert again.records == cache.records and again.etag == "test"


def test_historical_trades_are_only_real_dated_bars():
    from infrastructure.providers.bist_archive import historical_trades

    records = historical_trades()
    assert {s: len(rows) for s, rows in records.items()} == {
        "ISATR": 198,
        "ISKUR": 425,
        "UMPAS": 1379,
    }
    assert all(r["volume"] > 0 and r["time"] < "2022" for rows in records.values() for r in rows)


@pytest.mark.asyncio
async def test_archived_intraday_ranking_and_before(tmp_path):
    cache = BistArchive(tmp_path / "db.sqlite")
    cache.latest = "2026-12-25"
    cache.records = {
        "THYAO": {
            "date": cache.latest,
            "cells": {},
            "short": {},
            "last_price": {"source_time": NOW},
            "change_pct": 0,
        }
    }
    bars = [
        [
            (datetime(2026, 12, 25, 7, tzinfo=UTC) + timedelta(minutes=15 * i)).isoformat(),
            10,
            15,
            8,
            9 + i % 5,
            100,
        ]
        for i in range(32)
    ]
    cache.install_sessions({"THYAO": bars}, NOW)
    ranking = cache.ranking(["15m", "30m", "4h"], NOW)
    assert set(ranking) == {("THYAO", "15m"), ("THYAO", "30m")}
    assert not cache.ranking(["15m"], NOW + 3 * 86400)
    result = await cache.candles(
        "THYAO", "30m", 2, int(datetime.fromisoformat(bars[8][0]).timestamp() * 1000)
    )
    assert result[-1]["time"] == bars[6][0]
    snapshot = {
        "observed_at": NOW,
        "rows": {"THYAO": {"cells": {"15m": {"value": None}, "4h": {"value": None}}}},
    }
    cache.enrich(snapshot)
    cells = snapshot["rows"]["THYAO"]["cells"]
    assert cells["15m"]["last"]["value"] == ranking["THYAO", "15m"]
    assert cells["4h"]["closed_bars"] == 2
