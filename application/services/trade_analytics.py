from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from itertools import groupby
from math import isfinite
from typing import Any

from infrastructure.repositories.signal_trade_repository import iter_closed_trade_results

MAX_BUCKETS = 120
ZERO = Decimal(0)


def _amount(value: Decimal) -> float | None:
    result = float(value)
    return result if isfinite(result) else None


@dataclass(frozen=True)
class _Point:
    time: float
    pnl: Decimal


@dataclass
class _Curve:
    """Retain chronological extremes in a bounded set of time buckets."""

    first: _Point | None = None
    last: _Point | None = None
    bucket_ms: int = 1
    buckets: dict[int, tuple[_Point, _Point]] = field(default_factory=dict)

    def _store(self, point: _Point) -> None:
        assert self.first is not None
        key = int((point.time - self.first.time) // self.bucket_ms)
        low, high = self.buckets.get(key, (point, point))
        self.buckets[key] = (
            point if point.pnl < low.pnl else low,
            point if point.pnl > high.pnl else high,
        )

    def add(self, point: _Point) -> None:
        if self.first is None:
            self.first = point
        self.last = point
        self._store(point)
        if len(self.buckets) > MAX_BUCKETS:
            # Merge aligned buckets so extrema remain available at the coarser resolution.
            target = max(
                2, int((point.time - self.first.time) // (self.bucket_ms * MAX_BUCKETS)) + 1
            )
            self.bucket_ms *= 1 << (target - 1).bit_length()
            previous, self.buckets = self.buckets, {}
            for low, high in previous.values():
                self._store(low)
                self._store(high)

    def series(self) -> list[dict[str, float | None]]:
        if self.first is None or self.last is None:
            return []
        by_time = {
            self.first.time - 1: ZERO,
            self.first.time: self.first.pnl,
            self.last.time: self.last.pnl,
        }
        for low, high in self.buckets.values():
            by_time[low.time], by_time[high.time] = low.pnl, high.pnl
        return [{"time": time, "pnl": _amount(by_time[time])} for time in sorted(by_time)]


@dataclass
class _SymbolPnL:
    pnl: Decimal = ZERO
    trades: int = 0


@dataclass
class _CurrencyPnL:
    closed: int = 0
    measured: int = 0
    dated: int = 0
    cumulative: Decimal = ZERO
    peak: Decimal = ZERO
    max_drawdown: Decimal = ZERO
    drawdown_at: float | None = None
    curve: _Curve = field(default_factory=_Curve)
    symbols: dict[str, _SymbolPnL] = field(default_factory=dict)

    def add_closure(self, closed_at: datetime, pnl: Decimal, count: int) -> None:
        stamp = closed_at if closed_at.tzinfo else closed_at.replace(tzinfo=UTC)
        time = stamp.timestamp() * 1000
        self.dated += count
        self.cumulative += pnl
        self.peak = max(self.peak, self.cumulative)
        drawdown = self.peak - self.cumulative
        if drawdown > self.max_drawdown:
            self.max_drawdown, self.drawdown_at = drawdown, time
        self.curve.add(_Point(time, self.cumulative))

    def serialize(self) -> dict[str, Any]:
        symbols = sorted(self.symbols.items(), key=lambda pair: (-abs(pair[1].pnl), pair[0]))
        return {
            "closed_trades": self.closed,
            "measured_trades": self.measured,
            "dated_trades": self.dated,
            "chart_pnl": _amount(self.cumulative) if self.dated else None,
            "max_drawdown": _amount(self.max_drawdown) if self.dated else None,
            "drawdown_at": self.drawdown_at,
            "curve": self.curve.series(),
            "symbols": [
                {"symbol": symbol, "pnl": _amount(value.pnl), "trades": value.trades}
                for symbol, value in symbols
            ],
        }


def get_trade_analytics() -> dict[str, Any]:
    books = {"TRY": _CurrencyPnL(), "USDT": _CurrencyPnL()}
    unclassified = 0
    rows = iter_closed_trade_results()
    for (currency, closed_at), batch in groupby(
        rows, key=lambda row: (row["currency"], row["closed_at"])
    ):
        book = books.get(currency)
        if book is None:
            unclassified += sum(1 for _ in batch)
            continue
        combined, count = ZERO, 0
        for row in batch:
            book.closed += 1
            pnl = row["pnl"]
            if not isinstance(pnl, (float, int)) or not isfinite(pnl):
                continue
            book.measured += 1
            amount = Decimal(str(pnl))
            symbol = book.symbols.setdefault(row["symbol"], _SymbolPnL())
            symbol.pnl += amount
            symbol.trades += 1
            combined += amount
            count += 1
        if closed_at is not None and count:
            # Simultaneous closures have no known internal execution order.
            book.add_closure(closed_at, combined, count)
    return {
        "currencies": {currency: book.serialize() for currency, book in books.items()},
        "unclassified_trades": unclassified,
    }
