"""Bounded process-local counters. No symbol, account, payload or remote identifiers."""

import threading
import time
from contextlib import contextmanager

_lock = threading.Lock()
_stages = {}
_started = time.time_ns()


@contextmanager
def measure(stage, *, count=1, size=0):
    start = time.perf_counter_ns()
    cpu = time.thread_time_ns()
    failed = True
    try:
        yield
        failed = False
    finally:
        elapsed = time.perf_counter_ns() - start
        used = time.thread_time_ns() - cpu
        with _lock:
            if stage in _stages or len(_stages) < 64:
                row = _stages.setdefault(
                    stage,
                    {
                        "calls": 0,
                        "errors": 0,
                        "wall_ns": 0,
                        "cpu_ns": 0,
                        "max_ns": 0,
                        "items": 0,
                        "bytes": 0,
                    },
                )
                row["calls"] += 1
                row["errors"] += int(failed)
                row["items"] += count
                row["bytes"] += size
                row["wall_ns"] += elapsed
                row["cpu_ns"] += used
                row["max_ns"] = max(row["max_ns"], elapsed)
                row["last_utc_ns"] = time.time_ns()


def market_metrics():
    with _lock:
        return {
            "started_utc_ns": _started,
            "observed_utc_ns": time.time_ns(),
            "resolution_ns": round(time.get_clock_info("perf_counter").resolution * 1e9),
            "stages": {key: dict(row) for key, row in _stages.items()},
        }
