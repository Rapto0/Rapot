"""Private process-local, immutable scanner pages, bounded across both endpoints."""

import hashlib
import json
import secrets
import threading
import zlib
from collections import OrderedDict
from dataclasses import dataclass
from time import monotonic

from fastapi import HTTPException, Request

from api.auth import SESSION_COOKIE_NAME

MAX_BYTES = 8 * 1024 * 1024
MAX_VIEWS = 4
IDLE_SECONDS = 180
MAX_SECONDS = 600


def session_key(request: Request) -> bytes:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        token = request.cookies.get(SESSION_COOKIE_NAME, "")
    return hashlib.sha256(token.strip().encode()).digest()


def scope_key(user, payload, sources=()) -> bytes:
    # The caller has already authenticated the session and checked administrator rights.
    body = payload.model_dump_json(
        exclude={"snapshot_id": True, "page": True, "selection": {"page"}}
    )
    return hashlib.sha256(
        f"{user.username}\0{type(payload).__name__}\0{sources}\0{body}".encode()
    ).digest()


def scan_sources(request, payload):
    """Recheck grants before dereferencing a token, even for a frozen page."""
    from infrastructure.providers.market_registry import market_providers

    rights = market_providers.rights
    sources = []
    if payload.market == "Kripto":
        if rights.allows(("binance",), "derive", "display"):
            sources.append("binance")
    else:
        archive = getattr(request.app.state, "bist_archive", None) or market_providers.bist_archive
        if archive.permits("scan"):
            sources.append("archive")
        if (
            hasattr(payload, "selection")
            and getattr(request.app.state, "bist_cached_history", None) is not None
            and rights.allows(("yahoo",), "derive", "display")
            and (not sources or archive.permits("combine") and rights.allows(("yahoo",), "combine"))
        ):
            sources.append("cache")
    if not sources:
        if payload.snapshot_id:
            raise HTTPException(409, "Kesitin veri izni değişti. İlk sayfayı yenileyin.")
        raise HTTPException(503, "Piyasa verisi için gösterim ve hesaplama izni bekleniyor.")
    return tuple(sources)


@dataclass(slots=True)
class _View:
    session: bytes
    scope: bytes
    created: float
    used: float
    pages: tuple[bytes, ...]
    size: int


class SnapshotPages:
    def __init__(self):
        self._lock = threading.Lock()
        self._views: OrderedDict[str, _View] = OrderedDict()

    def _expire(self, now):
        for key, view in tuple(self._views.items()):
            if now - view.used >= IDLE_SECONDS or now - view.created >= MAX_SECONDS:
                del self._views[key]

    def clear(self, session):
        with self._lock:
            for key, view in tuple(self._views.items()):
                if view.session == session:
                    del self._views[key]

    def put(self, session, scope, pages):
        # Compress separately so a page request never decodes the full market.
        packed = []
        size = 0
        for page in pages:
            raw = json.dumps(page, separators=(",", ":"), allow_nan=False).encode()
            data = zlib.compress(raw, 1)
            size += len(data) + 64
            if size > MAX_BYTES:
                raise HTTPException(503, "Kesit kapasitesi aşıldı. Kapsamı daraltın.")
            packed.append(data)
        key = secrets.token_urlsafe(24)
        with self._lock:
            now = monotonic()
            self._expire(now)
            while len(self._views) >= MAX_VIEWS or (
                sum(view.size for view in self._views.values()) + size > MAX_BYTES
            ):
                self._views.popitem(last=False)
            self._views[key] = _View(session, scope, now, now, tuple(packed), size)
        return key

    def read(self, session, scope, key, index):
        with self._lock:
            now = monotonic()
            self._expire(now)
            view = self._views.get(key)
            if view is None or view.session != session or view.scope != scope:
                raise HTTPException(409, "Kesit değişti veya süresi doldu. İlk sayfayı yenileyin.")
            self._views.move_to_end(key)
            view.used = now
            binary = view.pages[min(index, len(view.pages) - 1)]
        return {
            **json.loads(zlib.decompress(binary)),
            "snapshot_id": key,
            "snapshot_age": max(0, now - view.created),
        }


scanner_pages = SnapshotPages()
