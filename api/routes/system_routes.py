import os
import shutil
import threading
import time
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from api.auth import get_current_admin_user
from api.rate_limit import limiter
from logger import get_logger

router = APIRouter(tags=["System"])
logger = get_logger(__name__)
LOG_PATH = Path("logs/trading_bot.log")
LOG_BLOCK_BYTES = 128 * 1024
LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
_LEVELS = {"WARNING": {"WARNING", "WARN"}, "ERROR": {"ERROR", "CRITICAL"}}


_cpu_lock = threading.Lock()
_previous_cpu = None


def _resources(proc=Path("/proc")):
    global _previous_cpu
    data = {}
    try:
        data["disk_free_mb"] = shutil.disk_usage(Path.cwd()).free // 2**20
        data["load_1m"] = float((proc / "loadavg").read_text().split()[0])
        memory = {
            row.split(":")[0]: int(row.split()[1])
            for row in (proc / "meminfo").read_text().splitlines()
            if row.startswith(("MemAvailable:", "SwapTotal:", "SwapFree:"))
        }
        data["ram_available_mb"] = memory["MemAvailable"] // 1024
        data["swap_used_mb"] = (memory["SwapTotal"] - memory["SwapFree"]) // 1024
        with _cpu_lock:
            parts = [int(v) for v in (proc / "stat").read_text().splitlines()[0].split()[1:9]]
            total, idle = sum(parts), sum(parts[3:5])
            if _previous_cpu and total > _previous_cpu[0]:
                used = 1 - (idle - _previous_cpu[1]) / (total - _previous_cpu[0])
                data["cpu_percent"] = round(max(0, min(100, used * 100)), 1)
            _previous_cpu = total, idle
    except (OSError, ValueError, IndexError, KeyError):
        pass
    return data


@router.get("/ops/telemetry", dependencies=[Depends(get_current_admin_user)])
@limiter.limit("30/minute")
def telemetry(request: Request) -> dict:
    from infrastructure.binance_market_gateway import market_gateway
    from infrastructure.market_metrics import market_metrics

    stream = market_gateway.stream
    archive = getattr(request.app.state, "bist_archive", None)
    now = time.time()
    sessions = archive.intraday if archive else {}
    daily = archive.records if archive else {}
    waiting_rights = archive is not None and not archive.permits("display")
    active = [r for s, r in sessions.items() if archive.active(s, now)]
    end = max((r["end"] for r in active), default=None)
    return {
        **_resources(),
        "market_metrics": market_metrics(),
        "cache_entries": stream.ticker_count + len(daily) + len(sessions),
        "providers": [
            market_gateway.diagnostics(),
            {
                "name": "Binance WebSocket",
                "status": "Bağlı" if stream.connected else "Kesik",
                "quota": f"{stream.ticker_count} fiyat kaydı",
            },
            {
                "name": "BIST gün içi",
                "status": "Kullanım izni bekleniyor"
                if waiting_rights
                else "Gecikmeli"
                if active
                else "Seans arşivi"
                if sessions
                else "Bekliyor",
                "quota": f"{len(active)} sembol · son mum {int((now - end) / 60)} dk önce"
                if end
                else f"{len(sessions)} kayıt",
            },
            {
                "name": "BIST kapanış",
                "status": "Kullanım izni bekleniyor"
                if waiting_rights
                else str(archive.latest)
                if daily
                else "Bekliyor",
                "quota": f"{len(daily)} kayıt",
            },
        ],
    }


def _log_entry(raw: bytes) -> dict[str, str]:
    line = raw.decode("utf-8", errors="replace").rstrip("\r")
    parts = line.split(" | ", 2)
    if len(parts) == 3:
        return {"timestamp": parts[0], "level": parts[1].strip(), "message": parts[2].strip()}
    return {"timestamp": "", "level": "INFO", "message": line.strip()}


def _read_log_page(
    limit: int, level: LogLevel | None, before: str | None
) -> tuple[list[dict[str, str]], str | None]:
    with LOG_PATH.open("rb") as stream:
        stat = os.fstat(stream.fileno())
        identity = f"{stat.st_dev:x}.{stat.st_ino:x}"
        end = stat.st_size
        if before is not None:
            cursor_identity, offset = before.rsplit(".", 1)
            end = int(offset, 16)
            if cursor_identity != identity or end > stat.st_size:
                raise HTTPException(409, "Log dosyası değişti. İlk sayfayı tekrar açın.")

        start = max(0, end - LOG_BLOCK_BYTES)
        stream.seek(max(0, start - 1))
        boundary = start == 0 or stream.read(1) == b"\n"
        data = stream.read(end - start)
    if not data:
        return [], None

    first = 0 if boundary else data.find(b"\n") + 1
    if not boundary and first == 0:
        return [], f"{identity}.{start:x}" if start else None
    # The next page starts before the incomplete line that fell outside this block.
    next_offset = start + first
    pos = len(data.rstrip(b"\n"))
    if end != stat.st_size and not data.endswith(b"\n"):
        pos = data.rfind(b"\n")
    matches = _LEVELS.get(level, {level})
    logs = []
    while pos > first:
        line_start = data.rfind(b"\n", first, pos) + 1
        line_start = max(first, line_start)
        entry = _log_entry(data[line_start:pos])
        if level is None or entry["level"].upper() in matches:
            logs.append(entry)
            if len(logs) == limit:
                next_offset = start + line_start
                break
        pos = line_start - 1
    return logs, f"{identity}.{next_offset:x}" if next_offset else None


@router.get(
    "/logs",
    dependencies=[Depends(get_current_admin_user)],
    responses={200: {"headers": {"X-Next-Log-Cursor": {"schema": {"type": "string"}}}}},
)
@limiter.limit("30/minute")
def get_system_logs(
    request: Request,
    response: Response,
    limit: int = Query(50, ge=1, le=500),
    level: LogLevel | None = None,
    before: str | None = Query(None, pattern=r"^[0-9a-f]{1,32}\.[0-9a-f]{1,32}\.[0-9a-f]{1,16}$"),
):
    try:
        logs, cursor = _read_log_page(limit, level, before)
    except FileNotFoundError as error:
        if before:
            raise HTTPException(409, "Log dosyası değişti. İlk sayfayı tekrar açın.") from error
        return []
    except OSError as error:
        logger.exception("System log retrieval failed.")
        raise HTTPException(503, "Log dosyası şu anda okunamıyor.") from error
    if cursor:
        response.headers["X-Next-Log-Cursor"] = cursor
    return logs
