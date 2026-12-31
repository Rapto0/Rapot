"""Offline benchmark of the 18-session closed RSI projection. Run with -I -B."""

import json
import logging
import os
import statistics
import subprocess
import sys
import tempfile
import time
from contextlib import chdir
from datetime import UTC, datetime, timedelta
from pathlib import Path


def main(original=None):
    from infrastructure.providers.bist_intraday_archive import project_intraday

    if original is not None:
        module = {"__name__": "reference_projection"}
        exec(compile(original, "reference_projection.py", "exec"), module)
        project_intraday = module["project_intraday"]
    first = datetime(2026, 12, 1, 7, tzinfo=UTC)
    rows = []
    for i in range(24):
        day = first + timedelta(days=i)
        if day.weekday() < 5:
            for j in range(32):
                rows.append(
                    [
                        (day + timedelta(minutes=15 * j)).isoformat(),
                        99,
                        113,
                        98,
                        100 + (j * 17 + i) % 11,
                        1000,
                    ]
                )
    baseline = project_intraday(rows, 1)
    samples = []
    for _ in range(7):
        start = time.perf_counter_ns()
        cpu = time.thread_time_ns()
        for _ in range(32):
            if project_intraday(rows, 1) != baseline:
                raise AssertionError("unstable projection")
        samples.append(
            ((time.thread_time_ns() - cpu) / 32e6, (time.perf_counter_ns() - start) / 32e6)
        )
    print(
        json.dumps(
            {
                "rows": len(rows),
                "n": 224,
                "rsi": {k: v["value"] for k, v in baseline[0].items()},
                "median_cpu_ms": statistics.median(s[0] for s in samples),
                "median_wall_ms": statistics.median(s[1] for s in samples),
                "samples_ms": samples,
            }
        )
    )


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    reference = (
        subprocess.check_output(
            [
                "git",
                "show",
                "01085f499e96eab29464eba64f784463621f7c9a:infrastructure/providers/bist_intraday_archive.py",
            ]
        )
        if "--baseline" in sys.argv
        else None
    )
    with tempfile.TemporaryDirectory() as directory, chdir(directory):
        os.environ["APP_ENV"] = "test"
        logging.getLogger("trading_bot").addHandler(logging.NullHandler())
        main(reference)
