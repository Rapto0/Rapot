"""Administrator-only RSI tracker snapshot."""

from time import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints, model_validator

from api.auth import User, get_current_admin_user
from api.rate_limit import limiter
from api.snapshot_pages import scan_sources, scanner_pages, scope_key, session_key
from application.services.rsi_tracker import DISPLAY_SECONDS, MAX_TRACKER_SYMBOLS, NATIVE_TIMEFRAMES
from domain.tracker_symbols import CRYPTO_PAIR

router = APIRouter(prefix="/market", tags=["Private market data"])
MAX_TRACKER_UNIVERSE = 1500
RsiBound = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]
RsiPeriod = Literal[
    "15m", "30m", "1h", "2h", "4h", "1D", "2D", "3D", "4D", "5D", "6D", "1W", "2W", "3W", "1M", "2M"
]


class RsiCriterion(BaseModel):
    period: RsiPeriod
    minimum: RsiBound = 0
    maximum: RsiBound = 100

    @model_validator(mode="after")
    def ordered(self):
        if self.minimum > self.maximum:
            raise ValueError("Alt RSI sınırı üst sınırı geçemez.")
        return self


class RsiOrder(BaseModel):
    period: RsiPeriod
    descending: bool = False


class TrackerSelection(BaseModel):
    page: int = Field(default=0, ge=0, lt=10000)
    size: Literal[10, 25, 50, 100] = 25
    search: str = Field(default="", max_length=32)
    descending: bool = False
    filters: list[RsiCriterion] = Field(default_factory=list, max_length=len(NATIVE_TIMEFRAMES))
    sort: RsiOrder | None = None


class RsiTrackerRequest(BaseModel):
    view: Annotated[str, StringConstraints(pattern=r"^[a-z0-9-]{16,48}$")]
    market: Literal["BIST", "Kripto"]
    symbols: list[Annotated[str, StringConstraints(pattern=r"^[A-Z0-9\u4e00-\u9fff]{1,24}$")]] = (
        Field(max_length=MAX_TRACKER_UNIVERSE)
    )
    periods: list[str] = Field(min_length=1, max_length=len(NATIVE_TIMEFRAMES))
    selection: TrackerSelection | None = None
    snapshot_id: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_-]{32}$")
    mode: Literal["auto", "closed", "developing"] = "auto"

    @model_validator(mode="after")
    def check_selection(self):
        if (
            len(set(self.symbols)) != len(self.symbols)
            or self.snapshot_id is not None
            and self.selection is None
            or self.selection is None
            and len(self.symbols) > MAX_TRACKER_SYMBOLS
            or len(set(self.periods)) != len(self.periods)
            or not all(tf in NATIVE_TIMEFRAMES for tf in self.periods)
            or any(not symbol.isascii() or len(symbol) > 20 for symbol in self.symbols)
            and self.market == "BIST"
            or self.market == "Kripto"
            and any(not CRYPTO_PAIR.fullmatch(symbol) for symbol in self.symbols)
        ):
            raise ValueError("Geçersiz RSI takipçi seçimi.")
        return self


def select_tracker_page(symbols, selection, scores, *, all_symbols=False):
    search = selection.search.strip().upper()
    candidates = sorted(
        (symbol for symbol in symbols if search in symbol), reverse=selection.descending
    )
    criteria = {item.period for item in selection.filters}
    if selection.sort:
        criteria.add(selection.sort.period)
    unknown = (
        [symbol for symbol in candidates if any((symbol, tf) not in scores for tf in criteria)]
        if criteria
        else []
    )
    matches = [
        symbol
        for symbol in candidates
        if all(
            (value := scores.get((symbol, item.period))) is not None
            and item.minimum <= value <= item.maximum
            for item in selection.filters
        )
    ]
    if selection.sort:

        def rank(symbol):
            value = scores.get((symbol, selection.sort.period))
            return (
                (True, 0)
                if value is None
                else (False, -value if selection.sort.descending else value)
            )

        matches.sort(key=rank)
    pages = max(1, (len(matches) + selection.size - 1) // selection.size)
    page = min(selection.page, pages - 1)
    start = page * selection.size
    return {
        "total": len(symbols),
        "candidates": len(candidates),
        "evaluated": len(candidates) - len(unknown),
        "matched": len(matches),
        "pages": pages,
        "page": page,
        "symbols": matches if all_symbols else matches[start : start + selection.size],
    }, unknown


@router.post("/rsi-tracker")
@limiter.limit("40/minute")
def rsi_tracker(
    request: Request, payload: RsiTrackerRequest, user: User = Depends(get_current_admin_user)
) -> dict:
    from application.services.advanced_alarm_market_data import get_advanced_market_data
    from application.services.bist_share_universe import share_universe

    if payload.market == "BIST" and not set(payload.symbols).issubset(share_universe().symbols):
        raise HTTPException(422, "Sembol BIST kataloğunda bulunmuyor.")
    sources = (
        scan_sources(request, payload) if payload.selection or payload.market == "BIST" else ()
    )
    custom = get_advanced_market_data().custom
    history = getattr(request.app.state, "rsi_tracker_history", None)
    cache = (
        getattr(request.app.state, "crypto_tracker_display", None)
        if payload.market == "Kripto"
        else None
    )
    view, market = (user.username, payload.view), payload.market
    bist_cache = (
        getattr(request.app.state, "bist_cached_history", None) if "cache" in sources else None
    )
    archive = getattr(request.app.state, "bist_archive", None) if "archive" in sources else None
    now = time()
    criteria = set()
    if payload.selection:
        criteria = {item.period for item in payload.selection.filters}
        if payload.selection.sort:
            criteria.add(payload.selection.sort.period)
    periods = set(payload.periods) | criteria
    columns = list(dict.fromkeys((*payload.periods, *sorted(criteria))))
    selection = payload.selection
    if selection and payload.snapshot_id:
        data = scanner_pages.read(
            session_key(request),
            scope_key(user, payload, sources),
            payload.snapshot_id,
            selection.page,
        )
        custom.tracker_snapshot(view, market, data["selection"]["symbols"], columns, warm=[])
        return data

    archive_generation = getattr(archive, "generation", None)
    if cache and hasattr(cache, "snapshot"):
        cache = cache.snapshot()
    if selection:
        # Materialize one immutable projection before sorting. Do not lease or
        # subscribe the entire market while collecting unleased observations.
        snapshot = {
            "snapshot_version": 2,
            "mode": payload.mode,
            "observed_at": now,
            "rows": {
                symbol: {
                    "source_time": None,
                    "price": None,
                    "cells": {
                        p: {"value": None, "bar_time": None, "status": "waiting"} for p in columns
                    },
                }
                for symbol in payload.symbols
            },
        }
        if market == "Kripto" and payload.mode == "auto":
            for symbol, saved in custom.tracker_saved_rows().items():
                if row := snapshot["rows"].get(symbol):
                    for p, point in saved["cells"].items():
                        if p in periods and 0 <= now - point["received_at"] <= DISPLAY_SECONDS:
                            row["cells"][p]["last"] = point
    else:
        snapshot = custom.tracker_snapshot(view, market, payload.symbols, columns)
    if cache:
        cache.enrich(snapshot)
    if bist_cache:
        bist_cache.enrich(snapshot)
    if archive:
        archive.enrich(snapshot)
    if history:
        snapshot = history.enrich(snapshot, market)
    if payload.mode != "auto":
        snapshot["mode"] = payload.mode

    chosen = {}
    if cache and payload.mode in ("closed", "auto"):
        chosen = {
            (s, p): point
            for s, p, point in cache.closed_readings(
                payload.symbols, columns, now, include_stale=True
            )
        }
    if payload.mode == "developing" and archive:
        chosen = archive.developing(payload.symbols, periods, now)
    if market == "Kripto" and (selection or payload.mode == "developing"):
        from infrastructure.binance_market_gateway import market_gateway

        tickers = market_gateway.stream.screener_tickers(payload.symbols)
        if payload.mode == "developing" and cache:
            chosen = cache.developing(payload.symbols, periods, tickers, now)
        for symbol, tick in tickers.items():
            if symbol in snapshot["rows"] and -5 <= now - tick[0] <= 30:
                row = snapshot["rows"][symbol]
                row.update(source_time=tick[0], price=tick[1])
                if len(tick) == 4:
                    row["change_pct"] = tick[2]
    live = {}
    if selection and market == "Kripto" and payload.mode != "closed":
        live = custom.screener_rsi(
            market, set(payload.symbols), {p: NATIVE_TIMEFRAMES[p] for p in columns}, now
        )
    scores = {}
    short = 0
    constant = 0
    for symbol, row in snapshot["rows"].items():
        for period, cell in row.get("cells", {}).items():
            key = (symbol, period)
            point = chosen.get(key)
            if (
                market == "Kripto"
                and payload.mode == "auto"
                and cell.get("last", {}).get("kind") == "closed"
            ):
                if point:
                    cell["last"] = point
                else:
                    cell["last"] = {**cell["last"], "current": False}
            if payload.mode != "auto" and not (
                market == "BIST" and (payload.mode == "closed" or period[-1] in "mh")
            ):
                if (
                    not selection
                    and payload.mode == "developing"
                    and market == "Kripto"
                    and cell["status"] in ("ready", "candle")
                ):
                    cell.pop("last", None)
                    continue
                cell.pop("last", None)
                if point:
                    cell.clear()
                    cell.update(value=None, bar_time=None, status="candle", last=point)
                elif (
                    cell.get("closed_status") == "insufficient" or cell["status"] == "insufficient"
                ):
                    cell.update(value=None, bar_time=None, status="insufficient")
                else:
                    cell.clear()
                    cell.update(value=None, bar_time=None, status="waiting")
            if key in live:
                value, source_time = live[key]
                if -5 <= now - source_time <= 30:
                    row["source_time"] = source_time
                    cell.clear()
                    cell.update(
                        status="ready",
                        value=value,
                        bar_time=None,
                        source="binance_spot",
                        source_time=source_time,
                    )
                    scores[key] = value
            if last := cell.get("last"):
                if last.get("current") is True and not row.get("adjustment_unverified"):
                    scores[key] = last["value"]
                elif (
                    market == "Kripto"
                    and payload.mode == "auto"
                    and last.get("kind") == "candle"
                    and point
                    and point.get("current") is True
                ):
                    scores[key] = point["value"]
            elif period in payload.periods and cell["status"] == "insufficient":
                if cell.get("closed_reason") == "constant_series":
                    constant += 1
                else:
                    short += 1

    if selection is None:
        return snapshot
    page, unknown = select_tracker_page(payload.symbols, selection, scores, all_symbols=True)
    ordered = page.pop("symbols")
    start = page["page"] * selection.size
    visible = ordered[start : start + selection.size]
    room = max(0, MAX_TRACKER_SYMBOLS - len(visible)) if criteria else 0
    lease = custom.tracker_snapshot(view, market, visible, columns, warm=unknown[:room])
    snapshot.update({k: v for k, v in lease.items() if k not in {"rows", "observed_at"}})
    # Attach period boundaries and warmup only to the very same observation.
    for symbol, row in lease["rows"].items():
        target = snapshot["rows"][symbol]
        for period, cell in row.get("cells", {}).items():
            current = target["cells"][period]
            if (
                current["status"] == "ready"
                and cell["status"] == "ready"
                and current["value"] == cell["value"]
                and current["source_time"] == row.get("source_time")
            ):
                current.update(cell)
                target["price"] = row.get("price")
            elif (
                current["status"] == "waiting"
                and not current.get("last")
                and cell["status"] in {"paused", "capacity", "unavailable"}
            ):
                current["status"] = cell["status"]
    snapshot["universe_coverage"] = {
        "numeric": sum(p in payload.periods for _, p in scores),
        "insufficient": short,
        "total": len(payload.symbols) * len(payload.periods),
        **({"constant": constant} if constant else {}),
    }
    rows = snapshot.pop("rows")

    def pages():
        for index in range(page["pages"]):
            start = index * selection.size
            symbols = ordered[start : start + selection.size]
            yield {
                **snapshot,
                "selection": {**page, "page": index, "symbols": symbols},
                "rows": {s: rows[s] for s in symbols},
            }

    if (
        getattr(archive, "generation", None) != archive_generation
        or scan_sources(request, payload) != sources
    ):
        raise HTTPException(409, "Veri hazırlanırken kesit değişti. İlk sayfayı yenileyin.")
    session, scope = session_key(request), scope_key(user, payload, sources)
    key = scanner_pages.put(session, scope, pages())
    return scanner_pages.read(session, scope, key, selection.page)
