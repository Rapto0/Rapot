import json
import zlib
from datetime import UTC, datetime
from types import SimpleNamespace

import pandas as pd
import pytest

from application.services.advanced_alarm_simulation import simulate_alarm
from application.services.bist_alarm_replay import ClosedBistReplay


def archive():
    days = pd.bdate_range("2021-01-01", "2026-12-28")
    rows = [
        {
            "time": d.date().isoformat(),
            "open": 100,
            "high": 110,
            "low": 90,
            "close": 95 + i % 10,
            "volume": None,
        }
        for i, d in enumerate(days)
    ]
    intraday = [
        [f"2026-12-28T07:{minute:02d}:00Z", 100, 103, 94, 102, None] for minute in [0, 15, 30, 45]
    ]
    return SimpleNamespace(
        daily=lambda s: rows,
        intraday={"DOAS": {"packed": zlib.compress(json.dumps(intraday).encode())}},
    )


NOW = datetime(2026, 12, 28, 8, 0, tzinfo=UTC).timestamp()


@pytest.mark.parametrize(
    "tf,field", [("1d", "rsi"), ("1wk", "rsi"), ("1d", "htf_rsi_score"), ("1d", "smi_votes")]
)
def test_saved_rule_families_use_closed_data_without_live_hub(tf, field):
    left = (
        {"field": "rsi", "period": 14}
        if field == "rsi"
        else {"field": "custom", "indicator": field, "output": "any_signal"}
    )
    result = simulate_alarm(
        None,
        {"symbol": "DOAS", "market_type": "BIST"},
        {"op": "lte", "left": {**left, "timeframe": tf}, "right": 100},
        tf,
        "once_per_bar",
        60,
        now=NOW,
        archive=archive(),
    )
    assert result["state"] == "ready", result["reason"]
    assert result["evaluated"] > 0 and result["bars"] <= 200
    assert result["source"] == "bist_closed"
    assert result["last_close"].startswith("2026-12-25")


def test_complete_intraday_buckets_only_after_delay_and_no_missing_volume_signal():
    replay = ClosedBistReplay(archive(), "DOAS", NOW)
    assert len(replay.rows("15")) == 3
    assert len(replay.rows("30")) == 1
    assert replay.rows("60") == []
    result = simulate_alarm(
        None,
        {"symbol": "DOAS", "market_type": "BIST"},
        {"op": "lte", "left": {"field": "volume"}, "right": 1},
        "15m",
        "once_per_bar",
        60,
        now=NOW,
        archive=archive(),
    )
    assert not result["triggers"] and result["state"] == "waiting"


def test_multiperiod_replay_and_preview():
    result = simulate_alarm(
        None,
        {"symbol": "DOAS", "market_type": "BIST"},
        {
            "op": "and",
            "children": [
                {"op": "gt", "left": {"field": "price"}, "right": 0},
                {
                    "op": "gt",
                    "left": {"field": "ema", "period": 20, "timeframe": "1wk"},
                    "right": 0,
                },
            ],
        },
        "1d",
        "once_per_bar",
        60,
        now=NOW,
        archive=archive(),
    )
    assert result["evaluated"] == 200 and result["triggers"]


@pytest.mark.parametrize(
    "indicator", ["htf_rsi_score", "rsi_snapshot", "smi_votes", "rmi_votes", "rsi_votes"]
)
def test_chart_preview_only_shows_closed_bars(indicator):
    from application.services.custom_indicators.catalog import validate_config

    replay = ClosedBistReplay(archive(), "DOAS", NOW)
    chart = replay.chart(indicator, validate_config(indicator, {}, "1D"), "1D")
    assert chart["latest"] and chart["latest"]["confirmed"]
    assert chart["source_timestamp"] + 900 <= NOW
    json.dumps(chart, allow_nan=False)


def test_weekly_replay_uses_calendar_weeks_and_excludes_the_open_week():
    data = archive()
    rows = [
        r for r in data.daily("DOAS") if r["time"] >= "2026-12-14" and r["time"] != "2026-12-16"
    ]
    data.daily = lambda _: rows
    replay = ClosedBistReplay(data, "DOAS", NOW)
    weeks = replay.rows("1W")
    assert [(r["time"], r["end"]) for _, _, r in weeks] == [
        ("2026-12-14", "2026-12-18"),
        ("2026-12-21", "2026-12-25"),
    ]


def test_telemetry_private_and_measured(authenticated_api_client, regular_api_client):
    assert regular_api_client.get("/ops/telemetry").status_code == 403
    res = authenticated_api_client.get("/ops/telemetry")
    assert res.status_code == 200
    assert res.headers["cache-control"] == "private, no-store"
    assert res.json()["disk_free_mb"] >= 0
    assert len(res.json()["providers"]) == 4
