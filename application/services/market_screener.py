"""Filter and page existing market observations without requesting indicator work."""

from math import ceil, isfinite
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, model_validator

from application.services.advanced_alarm_conditions import TIMEFRAMES, field_key
from application.services.advanced_alarm_market_data import DURATIONS
from application.services.rsi_tracker import NATIVE_TIMEFRAMES

Market = Literal["BIST", "Kripto"]
FieldName = Literal[
    "price",
    "change_pct",
    "volume_24h",
    "rsi",
    "ema20",
    "ema_trend",
    "combo_buy",
    "combo_sell",
    "hunter_dip",
    "hunter_top",
]
PRICE_FIELDS = ("price", "change_pct", "volume_24h")
ALARM_PERIODS = {"1D": "1d", "1W": "1wk", "1M": "1mo"}
STRATEGIES = {
    "combo_buy": ("combo", "buy"),
    "combo_sell": ("combo", "sell"),
    "hunter_dip": ("hunter", "buy"),
    "hunter_top": ("hunter", "sell"),
}


class Metric(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field: FieldName
    period: str | None = Field(default=None, max_length=4)

    @model_validator(mode="after")
    def validate_period(self):
        if self.field in PRICE_FIELDS:
            valid = self.period is None
        elif self.field == "rsi":
            valid = self.period in NATIVE_TIMEFRAMES
        else:
            valid = self.period in ALARM_PERIODS or (
                self.period in TIMEFRAMES and self.period not in ALARM_PERIODS.values()
            )
        if not valid:
            raise ValueError("Gösterge için geçerli bir zaman dilimi seçin.")
        return self

    @property
    def key(self) -> str:
        return f"{self.field}:{self.period}" if self.period else self.field

    @property
    def alarm_period(self) -> str | None:
        return ALARM_PERIODS.get(self.period, self.period)

    def series_key(self) -> str:
        if self.field in STRATEGIES:
            name, side = STRATEGIES[self.field]
            ref = {"field": name, "side": side}
        elif self.field in {"ema20", "ema_trend"}:
            ref = {"field": "ema", "period": 20}
        else:
            ref = {"field": "rsi", "period": 14}
        return field_key(ref, self.alarm_period)


class Criterion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    metric: Metric
    minimum: FiniteFloat | None = None
    maximum: FiniteFloat | None = None

    @model_validator(mode="after")
    def validate_range(self):
        if self.minimum is None and self.maximum is None:
            raise ValueError("En az bir sınır girin.")
        if self.minimum is not None and self.maximum is not None and self.minimum > self.maximum:
            raise ValueError("Alt sınır üst sınırı geçemez.")
        return self


class ScreenerQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    market: Market
    search: str = Field(default="", max_length=24)
    filters: list[Criterion] = Field(default_factory=list, max_length=8)
    sort: Metric | None = None
    descending: bool = True
    page: int = Field(default=1, ge=1, le=2000)
    limit: int = Field(default=25, ge=1, le=100)
    snapshot_id: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_-]{32}$")

    @model_validator(mode="after")
    def validate_limit(self):
        if self.limit > 50 and self.limit != 100:
            raise ValueError("En fazla 50 veya tam 100 satır seçin.")
        return self


class Reading(BaseModel):
    value: FiniteFloat
    as_of: float
    source: str
    kind: Literal["live", "closed"]
    warmup_bars: int | None = None


class ScreenerRow(BaseModel):
    symbol: str
    values: dict[str, Reading]


class ScreenerResult(BaseModel):
    snapshot_id: str | None = None
    snapshot_age: float = 0
    market: Market
    observed_at: float
    universe: int
    candidates: int
    matched: int
    coverage: dict[str, int]
    page: int
    pages: int
    limit: int
    rows: list[ScreenerRow]


def _readings(symbol, ticker, quote, metric_keys, series, live_rsi, now):
    readings = {}
    if ticker:
        timestamp, *values = ticker
        if -5 <= now - timestamp <= 90:
            for key, value in zip(PRICE_FIELDS, values, strict=True):
                if (
                    value is not None
                    and isfinite(value)
                    and (key == "change_pct" or (value > 0 if key == "price" else value >= 0))
                ):
                    readings[key] = Reading(
                        value=value, as_of=timestamp, source="binance_24h", kind="live"
                    )
    if quote and all(-5 <= now - when <= 30 for when in (quote.source, quote.received)):
        readings["price"] = Reading(
            value=quote.price, as_of=quote.source, source="bist_provider", kind="live"
        )
    for metric, period, cache_key in metric_keys:
        if metric.field == "rsi" and (live := live_rsi.get((symbol, metric.period))):
            value, timestamp = live
            readings[metric.key] = Reading(
                value=value, as_of=timestamp, source="native_rsi", kind="live"
            )
            continue
        current = series.get((symbol, period))
        if not current or not -5 <= now - current.received <= 180:
            continue
        point = next(
            (point for point in reversed(current.points) if point.confirmed and point.end <= now),
            None,
        )
        if point is None or now - point.end > DURATIONS[period] + 120:
            continue
        value = point.values.get(cache_key)
        if value is not None and isfinite(value):
            readings[metric.key] = Reading(
                value=value, as_of=point.end, source=current.source, kind="closed"
            )
    return readings


def _matches(values, filters):
    for criterion in filters:
        reading = values.get(criterion.metric.key)
        if (
            reading is None
            or (criterion.minimum is not None and reading.value < criterion.minimum)
            or (criterion.maximum is not None and reading.value > criterion.maximum)
        ):
            return False
    return True


def scan_market(
    query: ScreenerQuery,
    universe,
    tickers,
    read_inputs,
    now: float,
    *,
    archive=None,
    crypto_display=None,
    all_rows=False,
) -> ScreenerResult:
    search = query.search.strip().upper()
    members = {symbol for symbol in universe if search in symbol}
    fields = {item.metric.key: item.metric for item in query.filters}
    if query.sort:
        fields[query.sort.key] = query.sort
    metrics = [metric for metric in fields.values() if metric.period is not None]
    timeframes = {metric.alarm_period for metric in metrics if metric.alarm_period in DURATIONS}
    metric_keys = [(metric, metric.alarm_period, metric.series_key()) for metric in metrics]
    if query.market == "BIST":
        # Keep this snapshot independent of the live alarm engine.
        from application.services.bist_screener import archive_readings

        closed = archive_readings(archive, members, metrics, now) if archive else {}
        series, quotes, custom = {}, {}, None
    else:
        series, quotes, custom = read_inputs(query.market, members, timeframes)
    rsi_periods = {
        metric.period: NATIVE_TIMEFRAMES[metric.period]
        for metric in metrics
        if metric.field == "rsi"
    }
    live_rsi = custom.screener_rsi(query.market, members, rsi_periods, now) if custom else {}
    fallback = {}
    if query.market == "Kripto" and crypto_display and rsi_periods:
        # The checkpoint can contain observations of still-open candles. Only
        # verified, completed Binance candles can fill a missing current RSI.
        for symbol, period, point in crypto_display.closed_readings(members, rsi_periods, now):
            if point["current"]:
                fallback.setdefault(symbol, {})[f"rsi:{period}"] = Reading(
                    value=point["value"],
                    as_of=point["bar_end"],
                    source="binance_checkpoint",
                    kind="closed",
                    warmup_bars=point.get("warmup_bars"),
                )
    coverage = dict.fromkeys((*PRICE_FIELDS, *fields), 0)
    matched = []
    for symbol in sorted(members):
        values = (
            closed.get(symbol, {})
            if query.market == "BIST"
            else _readings(
                symbol, tickers.get(symbol), quotes.get(symbol), metric_keys, series, live_rsi, now
            )
        )
        for key, reading in fallback.get(symbol, {}).items():
            values.setdefault(key, reading)
        for metric in metrics:
            if (
                metric.field == "ema_trend"
                and (ema := values.pop(metric.key, None))
                and (price := values.get("price"))
            ):
                sign = (price.value > ema.value) - (price.value < ema.value)
                values[metric.key] = ema.model_copy(update={"value": float(sign)})
        for key in values:
            coverage[key] += 1
        if _matches(values, query.filters):
            matched.append(ScreenerRow(symbol=symbol, values=values))
    if query.sort:
        key = query.sort.key
        direction = -1 if query.descending else 1

        def order(row: ScreenerRow):
            value = row.values.get(key)
            return (value is None, value.value * direction if value is not None else 0, row.symbol)

        matched.sort(key=order)
    elif query.descending:
        matched.reverse()
    pages = max(1, ceil(len(matched) / query.limit))
    page = min(query.page, pages)
    start = (page - 1) * query.limit
    return ScreenerResult(
        market=query.market,
        observed_at=now,
        universe=len(universe),
        candidates=len(members),
        matched=len(matched),
        coverage=coverage,
        page=page,
        pages=pages,
        limit=query.limit,
        rows=matched if all_rows else matched[start : start + query.limit],
    )
