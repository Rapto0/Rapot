import gzip
import json
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest

from infrastructure.providers import bist_intraday_archive as archive

DAY = date(2026, 12, 25)


def _entries():
    return [
        [f"{10 + i // 4:02d}:{15 * (i % 4):02d}", 100 + i, 103 + i, 99 + i, 102 + i, 50 + i]
        for i in range(32)
    ]


def _file(day, entries, **overrides):
    metadata = {
        "tarih": day.isoformat(),
        "aralik": "15m",
        "saat_dilimi": "Europe/Istanbul",
        "kaynak": "yfinance",
        "veri": {"THYAO": entries, "BAD": entries},
    }
    return gzip.compress(json.dumps({**metadata, **overrides}).encode())


def test_only_traded_records_and_complete_aligned_groups():
    items = _entries()
    items[0][-1] = 0
    items[1][2] = 1
    del items[6]
    items.insert(0, ["09:45", 1, 1, 1, 1, 1])
    items.append(["18:00", 1, 1, 1, 1, 1])
    data = archive._parse(_file(DAY, items), DAY, {"THYAO"})
    assert set(data) == {"THYAO"}
    rows = data["THYAO"]
    assert rows[0][0] == "2026-12-25T07:30:00Z"
    assert len(archive.aggregate(rows, "15m")) == 29
    assert len(archive.aggregate(rows, "30m")) == 14
    assert len(archive.aggregate(rows, "1h")) == 6
    assert len(archive.aggregate(rows, "2h")) == 3
    assert archive.aggregate(rows, "4h") == [
        {
            "time": "2026-12-25T11:00:00Z",
            "open": 116,
            "high": 134,
            "low": 115,
            "close": 133,
            "volume": 1176,
        }
    ]
    cells, short = archive.project_intraday(rows, 1234)
    assert short == {"30m": 14, "1h": 6, "2h": 3, "4h": 1}
    assert cells["15m"]["value"] == 100
    assert cells["15m"]["date"] == DAY.isoformat()
    assert cells["15m"]["source"] == "bist_intraday_archive"
    assert cells["15m"]["bar_end"] == datetime(2026, 12, 25, 15, tzinfo=UTC).timestamp()


@pytest.mark.parametrize(
    "metadata",
    [{"tarih": "2026-12-24"}, {"aralik": "1h"}, {"saat_dilimi": "UTC"}, {"kaynak": "unknown"}],
)
def test_reject_incompatible_metadata(metadata):
    with pytest.raises(ValueError):
        archive._parse(_file(DAY, _entries(), **metadata), DAY, {"THYAO"})


def test_reject_duplicates_and_decompression_overrun():
    with pytest.raises(ValueError):
        archive._parse(_file(DAY, _entries() + [_entries()[0]]), DAY, {"THYAO"})
    with pytest.raises(ValueError):
        archive._parse(gzip.compress(b" " * (archive.MAX_JSON + 1)), DAY, {"THYAO"})


def test_cached_replay_post_close_cutoff_and_failure_recovery(tmp_path, monkeypatch):
    calls = []

    def download(client, day, deadline):
        calls.append(day)
        return _file(day, _entries())

    monkeypatch.setattr(archive, "last_day_for_history", lambda before: DAY)
    monkeypatch.setattr(archive, "_download", download)
    first = archive.fetch_sessions(tmp_path, DAY + timedelta(days=4))
    assert len(calls) == 18 and calls[0] == DAY and all(d.weekday() < 5 for d in calls)
    records = first["THYAO"]
    assert len(records) == 18 * 32 and records == sorted(records)
    cells, short = archive.project_intraday(records, 4567)
    assert set(cells) == set(archive.PERIODS) and short == {}
    assert all(cell["date"] == DAY.isoformat() for cell in cells.values())
    assert archive.fetch_sessions(tmp_path, DAY) == first and len(calls) == 18
    root = tmp_path / "bist-intraday-v1"
    (root / f"session-{DAY}.json.gz").write_bytes(b"bad")
    unrelated = root / "notes.txt"
    unrelated.write_text("keep", encoding="utf8")
    expired = root / "session-2025-01-02.json.gz"
    expired.write_bytes(b"old")

    def unavailable(client, day, deadline):
        raise httpx.ReadTimeout("down")

    monkeypatch.setattr(archive, "_download", unavailable)
    replay = archive.fetch_sessions(tmp_path, DAY)
    assert replay["THYAO"] == records[:-32]
    assert unrelated.exists() and not expired.exists()
    assert archive.fetch_sessions(tmp_path / "empty", DAY) == {}
