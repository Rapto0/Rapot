from __future__ import annotations

from collections.abc import Iterator
from math import isfinite
from sys import float_info
from typing import Any

from sqlalchemy import and_, case, func, select
from sqlalchemy.engine import RowMapping


def list_signals(
    *,
    symbol: str | None,
    strategy: str | None,
    signal_type: str | None,
    market_type: str | None,
    special_tag: str | None,
    limit: int,
) -> list[Any]:
    from db_session import get_session
    from models import Signal

    with get_session() as session:
        query = session.query(Signal)

        if symbol:
            query = query.filter(Signal.symbol == symbol.upper())
        if strategy:
            query = query.filter(Signal.strategy == strategy.upper())
        if signal_type:
            query = query.filter(Signal.signal_type == signal_type.upper())
        if market_type:
            query = query.filter(Signal.market_type == market_type)
        if special_tag:
            query = query.filter(Signal.special_tag == special_tag)

        return query.order_by(Signal.created_at.desc()).limit(limit).all()


def get_signal_by_id(signal_id: int) -> Any | None:
    from db_session import get_session
    from models import Signal

    with get_session() as session:
        return session.query(Signal).filter(Signal.id == signal_id).first()


def list_trades(*, symbol: str | None, status: str | None, limit: int) -> list[Any]:
    from db_session import get_session
    from models import Trade

    with get_session() as session:
        query = session.query(Trade)

        if symbol:
            query = query.filter(Trade.symbol == symbol.upper())
        if status:
            query = query.filter(Trade.status == status.upper())

        return query.order_by(Trade.created_at.desc()).limit(limit).all()


def _quote_currency(trade, symbol):
    crypto = and_(trade.market_type == "Kripto", ~symbol.op("GLOB")("*[^A-Z0-9]*"))
    return case(
        (trade.market_type == "BIST", "TRY"),
        (and_(crypto, func.length(symbol) > 4, symbol.endswith("USDT")), "USDT"),
        (and_(crypto, func.length(symbol) > 3, symbol.endswith("TRY")), "TRY"),
    )


def _finite_amount(value: float | None) -> float | None:
    return float(value) if value is not None and isfinite(value) else None


def get_trade_stats_aggregate() -> dict[str, int | float | None]:
    from db_session import get_session
    from models import Trade

    # Trade statistics share one snapshot; retired signal/scan history is not read.
    currency = _quote_currency(Trade, func.upper(func.trim(Trade.symbol)))
    closed = Trade.status == "CLOSED"

    def realized(unit: str):
        scope = and_(closed, currency == unit)
        count = func.count().filter(scope)
        measured = func.count().filter(scope, Trade.pnl.between(-float_info.max, float_info.max))
        return case((count == 0, 0.0), (count == measured, func.sum(Trade.pnl).filter(scope)))

    statement = select(
        func.count().label("total_trades"),
        func.count().filter(Trade.status == "OPEN").label("open_trades"),
        func.count().filter(closed).label("closed_trades"),
        func.count().filter(closed, Trade.pnl > 0).label("winning_trades"),
        func.sum(Trade.pnl).filter(closed).label("total_pnl"),
        realized("TRY").label("realized_try"),
        realized("USDT").label("realized_usdt"),
    )
    with get_session() as session:
        row = session.execute(statement).mappings().one()
    return {
        **row,
        "total_pnl": _finite_amount(row["total_pnl"]) or 0.0,
        "realized_try": _finite_amount(row["realized_try"]),
        "realized_usdt": _finite_amount(row["realized_usdt"]),
    }


def get_open_trade_exposure() -> list[dict[str, Any]]:
    """Group all open positions by quote symbol, independently of history pagination."""
    from db_session import get_session
    from models import Trade

    symbol = func.upper(func.trim(Trade.symbol))
    currency = _quote_currency(Trade, symbol).label("currency")
    quote = case((and_(Trade.market_type == "Kripto", currency.is_not(None)), symbol)).label(
        "symbol"
    )
    cost = Trade.price * Trade.quantity
    valid = and_(
        quote.is_not(None),
        Trade.direction.in_(("BUY", "SELL")),
        Trade.price > 0,
        Trade.quantity > 0,
        cost > 0,
        cost <= float_info.max,
    )
    direction = case((Trade.direction == "BUY", 1), else_=-1)
    statement = (
        select(
            currency,
            quote,
            func.count().label("positions"),
            func.count().filter(valid).label("priceable"),
            func.sum(direction * Trade.quantity).filter(valid).label("net_quantity"),
            func.sum(direction * cost).filter(valid).label("net_cost"),
        )
        .where(Trade.status == "OPEN")
        .group_by(currency, quote)
        .order_by(currency, quote)
    )
    with get_session() as session:
        return [
            {
                **row,
                "net_quantity": _finite_amount(row["net_quantity"]),
                "net_cost": _finite_amount(row["net_cost"]),
            }
            for row in session.execute(statement).mappings()
        ]


def iter_closed_trade_results() -> Iterator[RowMapping]:
    from db_session import get_session
    from models import Trade

    symbol = func.upper(func.trim(Trade.symbol)).label("symbol")
    currency = _quote_currency(Trade, symbol).label("currency")
    statement = (
        select(currency, symbol, Trade.pnl, Trade.closed_at)
        .where(Trade.status == "CLOSED")
        .order_by(currency, Trade.closed_at, Trade.id)
        .execution_options(yield_per=512)
    )
    with get_session() as session:
        yield from session.execute(statement).mappings()
