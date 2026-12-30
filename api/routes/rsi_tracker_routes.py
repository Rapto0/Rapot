"""Administrator-only RSI tracker snapshot."""

from time import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints, model_validator

from api.auth import User, get_current_admin_user
from api.rate_limit import limiter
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
    mode: Literal["auto", "closed", "developing"] = "auto"

    @model_validator(mode="after")
    def check_selection(self):
        if (
            len(set(self.symbols)) != len(self.symbols)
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


def select_tracker_page(symbols, selection, scores):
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
        "symbols": matches[start : start + selection.size],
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
    custom = get_advanced_market_data().custom
    history = getattr(request.app.state, "rsi_tracker_history", None)
    cache = (
        getattr(request.app.state, "crypto_tracker_display", None)
        if payload.market == "Kripto"
        else None
    )
    view, market = (user.username, payload.view), payload.market
    bist_cache = (
        getattr(request.app.state, "bist_cached_history", None) if market == "BIST" else None
    )
    archive = getattr(request.app.state, "bist_archive", None) if market == "BIST" else None
    now = time()
    criteria = set()
    if payload.selection:
        criteria = {item.period for item in payload.selection.filters}
        if payload.selection.sort:
            criteria.add(payload.selection.sort.period)
    periods = set(payload.periods) | criteria
    chosen = {}
    if payload.mode == "closed" and cache:
        chosen = {
            (s, p): {**point, "source": "binance_spot"}
            for s, p, point in cache.closed_readings(payload.symbols, periods, now)
        }
    if payload.mode == "developing":
        if archive:
            chosen = archive.developing(payload.symbols, periods, now)
        elif cache:
            from infrastructure.binance_market_gateway import market_gateway

            tickers = market_gateway.stream.screener_tickers(payload.symbols)
            chosen = cache.developing(payload.symbols, periods, tickers, now)
    if payload.selection is None:
        snapshot = custom.tracker_snapshot(view, market, payload.symbols, payload.periods)
    else:
        selection = payload.selection
        requested_periods = periods
        stored = history.ranking(market, requested_periods, now) if history else {}
        if cache:
            stored.update(cache.ranking(requested_periods, now))
        if bist_cache:
            stored.update(
                {
                    key: score
                    for key, score in bist_cache.ranking(requested_periods, now).items()
                    if not archive or key[0] not in archive.records
                }
            )
        if archive:
            stored.update(archive.ranking(requested_periods, now))
        if payload.mode == "closed" and cache:
            stored = {k: v["value"] for k, v in chosen.items()}
        if payload.mode == "developing":
            if market == "BIST":
                stored = {k: v for k, v in stored.items() if k[1][-1] in "mh"}
                stored.update({k: v["value"] for k, v in chosen.items()})
            else:
                stored = {k: v["value"] for k, v in chosen.items()}
                stored.update(
                    {
                        key: point[0]
                        for key, point in custom.screener_rsi(
                            market,
                            set(payload.symbols),
                            {p: NATIVE_TIMEFRAMES[p] for p in periods},
                            now,
                        ).items()
                    }
                )
        members = set(payload.symbols)
        requested_columns = set(payload.periods)
        prepared = sum(
            symbol in members and period in requested_columns for symbol, period in stored
        )
        insufficient = cache.insufficient(requested_columns, now) if cache else set()
        short = sum(
            symbol in members and (symbol, period) not in stored for symbol, period in insufficient
        )
        if archive:
            short += sum(
                (s, p) not in stored
                for s, r in archive.current(now).items()
                if s in members
                for p in r["short"]
                if p in requested_columns
            )
        scores = {key: value for key, value in stored.items() if key[1] in criteria}
        if market == "Kripto" and criteria and payload.mode == "auto":
            scores.update(
                {
                    (symbol, period): point["value"]
                    for symbol, row in custom.tracker_saved_rows().items()
                    for period, point in row["cells"].items()
                    if period in criteria
                    and 0 <= now - point["received_at"] <= DISPLAY_SECONDS
                    and (not cache or cache.prefer_observation(symbol, period, point, now))
                }
            )
            scores.update(
                {
                    key: point[0]
                    for key, point in custom.screener_rsi(
                        market,
                        set(payload.symbols),
                        {period: NATIVE_TIMEFRAMES[period] for period in criteria},
                        now,
                    ).items()
                }
            )
        page, unknown = select_tracker_page(payload.symbols, selection, scores)
        periods = list(dict.fromkeys((*payload.periods, *sorted(criteria))))
        room = max(0, MAX_TRACKER_SYMBOLS - len(page["symbols"])) if criteria else 0
        snapshot = custom.tracker_snapshot(
            view, market, page["symbols"], periods, warm=unknown[:room]
        )
        snapshot["selection"] = page
        snapshot["universe_coverage"] = {
            "numeric": prepared,
            "insufficient": short,
            "total": len(members) * len(requested_columns),
        }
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
        for symbol, row in snapshot["rows"].items():
            for period, cell in row["cells"].items():
                if market == "BIST" and (payload.mode == "closed" or period[-1] in "mh"):
                    continue
                if payload.mode == "developing" and market == "Kripto":
                    cell.pop("last", None)
                    if cell["status"] in ("ready", "candle"):
                        continue
                    point = chosen.get((symbol, period))
                    if not point and cell["status"] == "insufficient":
                        continue
                    cell.clear()
                    cell.update(
                        value=None,
                        bar_time=None,
                        status="candle" if point else "waiting",
                    )
                    if point:
                        cell["last"] = point
                    continue
                point = chosen.get((symbol, period))
                if (
                    point is None
                    and payload.mode == "closed"
                    and cell.get("last", {}).get("kind") == "closed"
                ):
                    point = cell["last"]
                if not point and cell["status"] == "insufficient":
                    continue
                cell.clear()
                cell.update(
                    value=None,
                    bar_time=None,
                    status="candle" if point else "waiting",
                )
                if point:
                    cell["last"] = point
    return snapshot
