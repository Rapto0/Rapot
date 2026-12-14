import os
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
