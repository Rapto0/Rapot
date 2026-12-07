"""Missing/sentinel volume is not a zero-volume market observation."""

import numpy as np
import pandas as pd
import pytest

from application.services.market_volume_quality import frame_volume_quality, native_volume


@pytest.mark.parametrize(
    "value", [None, True, -1, 1e100, 10**1000, float("nan"), float("inf"), "0"]
)
def test_non_native_or_invalid_volume_is_unknown(value):
    assert native_volume(value) is None


@pytest.fixture
def frame():
    close = np.linspace(100, 110, 80) + np.sin(np.arange(80))
    return pd.DataFrame(
        {"Open": close, "High": close + 1, "Low": close - 1, "Close": close, "Volume": 0},
        index=pd.date_range("2026-01-01", periods=80, tz="Europe/Istanbul"),
    )


def test_zero_requires_native_provenance_and_invalid_values_override_stale_metadata(frame):
    assert native_volume(0) == 0
    assert frame_volume_quality(frame)["state"] == "unverified"
    frame.attrs.update(volume_verified=False, volume_unavailable_rows=80)
    assert frame_volume_quality(frame)["state"] == "unavailable"
    frame.attrs.update(volume_verified=True, volume_unavailable_rows=0)
    assert frame_volume_quality(frame)["state"] == "verified"
    frame["Volume"] = 1e100
    assert frame_volume_quality(frame)["verified"] is False
