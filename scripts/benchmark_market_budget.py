"""Synthetic archive and snapshot storage budget. Run with Python 3.12 -I -B.

Each child measures increments after common imports. This is a component test,
not server RSS, browser latency, WAL or the cost of preparing all scanner rows.
"""

import ctypes
import gc
import json
import logging
import os
import random
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = "01085f499e96eab29464eba64f784463621f7c9a"
MIB = 1024**2
NOW = int(datetime(2026, 12, 24, 15, 30, tzinfo=UTC).timestamp())


def memory():
    """Current resident and process lifetime high-water bytes."""
    if sys.platform == "win32":
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("faults", wintypes.DWORD),
                ("peak", ctypes.c_size_t),
                ("rss", ctypes.c_size_t),
                ("rest", ctypes.c_size_t * 6),
            ]

        current = ctypes.WinDLL("kernel32").GetCurrentProcess
        current.restype = wintypes.HANDLE
        read = ctypes.WinDLL("psapi", use_last_error=True).GetProcessMemoryInfo
        read.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
        info = Counters()
        info.cb = ctypes.sizeof(info)
        if not read(current(), ctypes.byref(info), info.cb):
            raise ctypes.WinError(ctypes.get_last_error())
        return info.rss, info.peak
    import resource

    pages = int(Path("/proc/self/statm").read_text().split()[1])
    return pages * os.sysconf("SC_PAGE_SIZE"), resource.getrusage(
        resource.RUSAGE_SELF
    ).ru_maxrss * 1024


def quarters():
    first = datetime(2026, 12, 1, 7, tzinfo=UTC)
    rows = []
    for i in range(24):
        day = first + timedelta(days=i)
        if day.weekday() < 5:
            for j in range(32):
                stamp = (day + timedelta(minutes=15 * j)).strftime("%Y-%m-%dT%H:%M:%SZ")
                p = (99, 101, 99, 96)[j % 4]
                rows.append([stamp, p, p, p, p, None])
    return rows


def pages(view, periods):
    rng = random.Random(view)
    for page in range(60):
        symbols = [f"S{i:04d}USDT" for i in range(page * 25, page * 25 + 25)]
        rows = {}
        for symbol in symbols:
            cells = {}
            for tf in periods:
                point = {
                    "kind": "closed",
                    "value": rng.random() * 100,
                    "source": "synthetic",
                    "current": True,
                    "bar_time": NOW - 1800,
                    "bar_end": NOW - 900,
                    "received_at": NOW,
                    "warmup_bars": 240,
                }
                cells[tf] = {"value": None, "status": "candle", "bar_time": None, "last": point}
            rows[symbol] = {"source_time": NOW, "price": 99, "cells": cells}
        yield {
            "snapshot_version": 2,
            "observed_at": NOW,
            "mode": "closed",
            "rows": rows,
            "selection": {"page": page, "pages": 60, "total": 1500, "symbols": symbols},
        }


def worker(reference):
    peak_disk = 0

    def audit(event, args):
        nonlocal peak_disk
        if event in ("socket.connect", "socket.getaddrinfo", "socket.bind"):
            raise RuntimeError("Offline benchmark")
        # CPython emits this audit event before the atomic os.replace call.
        if event == "os.rename" and Path(args[1]).name == "bist-sessions-v2.bin":
            peak_disk = max(
                peak_disk, sum(p.stat().st_size for p in map(Path, args[:2]) if p.exists())
            )

    sys.addaudithook(audit)
    sys.path.insert(0, str(ROOT))
    logging.getLogger("trading_bot").addHandler(logging.NullHandler())
    import infrastructure.providers

    if reference:
        infrastructure.providers.__path__.insert(
            0, str(Path(reference) / "infrastructure/providers")
        )
    from api.snapshot_pages import SnapshotPages
    from application.services.bist_share_universe import share_universe
    from application.services.rsi_tracker import NATIVE_TIMEFRAMES
    from infrastructure.providers import bist_archive

    if reference and not Path(bist_archive.__file__).is_relative_to(reference):
        raise RuntimeError("Baseline provider overlay missing")
    archive = bist_archive.BistArchive(Path.cwd() / "test.sqlite3")
    symbols, rows = share_universe().symbols, quarters()
    if (len(symbols), len(rows), len(NATIVE_TIMEFRAMES)) != (632, 576, 16):
        raise RuntimeError("Unexpected workload")
    memory()
    gc.collect()
    initial, initial_peak = memory()
    start = time.perf_counter()
    archive.install_sessions(((s, rows) for s in symbols), NOW, delayed=True)
    installed = time.perf_counter() - start
    if len(archive.intraday) != len(symbols) or any(
        item["count"] != len(rows) for item in archive.intraday.values()
    ):
        raise RuntimeError("Incomplete archive")
    # A correction forces all symbols through an atomic checkpoint replacement.
    last = [[rows[-1][0], 97, 97, 97, 97, None]]
    archive.install_sessions(((s, last) for s in symbols), NOW + 1, delayed=True)
    disk = archive.session_path.stat().st_size
    if peak_disk <= disk or any(r["today"]["close"] != 97 for r in archive.intraday.values()):
        raise RuntimeError("Checkpoint replacement not observed")
    gc.collect()
    projected, archive_peak = memory()
    cache = SnapshotPages()
    count = 0
    if not reference:
        ids = [cache.put(b"test", bytes([i]), pages(i, NATIVE_TIMEFRAMES)) for i in range(4)]
        for i, key in enumerate(ids):
            for index in range(60):
                page = cache.read(b"test", bytes([i]), key, index)
                count += sum(len(r["cells"]) for r in page["rows"].values())
        if count != 96000:
            raise RuntimeError("Incomplete snapshots")
    gc.collect()
    final, peak = memory()
    print(
        json.dumps(
            {
                "archive_seconds": round(installed, 3),
                "rss_initial": initial,
                "rss_initial_peak": initial_peak,
                "rss_archive": projected,
                "rss_archive_peak": archive_peak,
                "rss_final": final,
                "rss_peak": peak,
                "rss_growth": final - initial,
                "rss_peak_growth": peak - initial,
                "snapshot_cells": count,
                "snapshot_rss_growth": final - projected,
                "snapshot_budget_bytes": sum(v.size for v in cache._views.values()),
                "file_bytes": disk,
                "disk_peak_bytes": peak_disk,
            }
        )
    )


def main():
    with tempfile.TemporaryDirectory(prefix="rapot-budget-") as temp:
        root = Path(temp)
        # Project libraries stay common. Only the archive provider code and
        # calendar differ. The reference lacks the new frozen snapshot cache.
        names = [
            "bist_archive",
            "bist_intraday_archive",
            "bist_cached_history",
            "bist_daily",
            "bist_delayed",
            "market_registry",
            "exchange_calendar",
        ]
        for name in [
            *(f"infrastructure/providers/{n}.py" for n in names),
            "frontend/src/lib/exchange-days.json",
        ]:
            path = root / "baseline" / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(
                subprocess.check_output(["git", "show", f"{REFERENCE}:{name}"], cwd=ROOT)
            )
        env = {
            k: v
            for k, v in os.environ.items()
            if k.upper() in {"PATH", "WINDIR", "SYSTEMROOT", "TEMP", "TMP", "TZ"}
        }
        env["APP_ENV"] = "test"
        env["JWT_SECRET_KEY"] = os.urandom(32).hex()
        results = {}
        for mode in ("reference", "current"):
            directory = root / mode
            directory.mkdir()
            source = str(root / "baseline") if mode == "reference" else ""
            cmd = [
                sys.executable,
                "-I",
                "-B",
                "-X",
                "utf8",
                str(Path(__file__).resolve()),
                "--worker",
                source,
            ]
            results[mode] = json.loads(subprocess.check_output(cmd, cwd=directory, env=env))
        results["increment_mib"] = {
            k: round((results["current"][k] - results["reference"][k]) / MIB, 3)
            for k in ("rss_growth", "rss_peak_growth", "file_bytes", "disk_peak_bytes")
        }
        print(json.dumps(results, indent=2))


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--worker":
        worker(sys.argv[2])
    else:
        main()
