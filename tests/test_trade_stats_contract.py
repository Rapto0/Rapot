"""Exercise persisted trade status aggregation through the public stats contract."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import event, text

from application.services import trade_analytics
from db_session import get_engine, get_session
from infrastructure.repositories.signal_trade_repository import get_trade_stats_aggregate
from models import Trade


def test_stats_counts_only_closed_trades_and_realized_pnl(authenticated_api_client) -> None:
    with get_session() as session:
        for status, pnl in (
            ("CLOSED", 50.0),
            ("CLOSED", -20.0),
            ("CLOSED", 0.0),
            ("OPEN", 900.0),
            ("CANCELLED", 800.0),
            ("LEGACY", 700.0),
        ):
            session.add(
                Trade(
                    symbol="TESTUSDT",
                    market_type="Kripto",
                    direction="BUY",
                    price=100.0,
                    quantity=5.0,
                    status=status,
                    pnl=pnl,
                    created_at=datetime(2026, 9, 10),
                )
            )

    response = authenticated_api_client.get("/stats")
    assert response.status_code == 200
    stats = response.json()
    assert stats["total_trades"] == 6
    assert stats["open_trades"] == 1
    assert stats["closed_trades"] == 3
    assert stats["total_pnl"] == 30.0
    assert stats["realized_pnl_by_currency"] == {"TRY": 0.0, "USDT": 30.0}
    assert stats["win_rate"] == 33.33


def test_empty_stats_exposes_zero_closed_trades(authenticated_api_client) -> None:
    response = authenticated_api_client.get("/stats")
    assert response.status_code == 200
    stats = response.json()
    assert stats["total_trades"] == 0
    assert stats["open_trades"] == 0
    assert stats["closed_trades"] == 0
    assert stats["total_pnl"] == 0.0
    assert stats["realized_pnl_by_currency"] == {"TRY": 0.0, "USDT": 0.0}
    assert stats["win_rate"] == 0.0
    assert "scan_count" not in stats and "total_signals" not in stats


def test_trade_statistics_do_not_query_retired_history() -> None:
    statements = []

    def record(_connection, _cursor, statement, _parameters, _context, _many):
        statements.append(statement)

    engine = get_engine()
    event.listen(engine, "before_cursor_execute", record)
    try:
        stats = get_trade_stats_aggregate()
    finally:
        event.remove(engine, "before_cursor_execute", record)
    assert stats["total_trades"] == 0
    assert len(statements) == 1
    assert "trades" in statements[0]
    assert all(name not in statements[0] for name in ("signals", "scan_history", "bot_stats"))


def test_legacy_unmeasured_pnl_is_returned_as_null(authenticated_api_client) -> None:
    with get_session() as session:
        session.add(
            Trade(
                symbol="TESTUSDT",
                market_type="Kripto",
                direction="BUY",
                price=100.0,
                quantity=5.0,
                status="CLOSED",
                created_at=datetime(2026, 9, 10),
            )
        )
        session.flush()
        # The existing schema allows NULL; do not let the ORM's insert default mask it.
        session.execute(text("UPDATE trades SET pnl = NULL WHERE symbol = 'TESTUSDT'"))

    response = authenticated_api_client.get("/trades")
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["pnl"] is None
    assert response.json()[0]["status"] == "CLOSED"
    assert authenticated_api_client.get("/stats").json()["realized_pnl_by_currency"]["USDT"] is None

    with get_session() as session:
        session.add(
            Trade(
                symbol="ETHUSDT",
                market_type="Kripto",
                direction="BUY",
                price=100.0,
                quantity=1,
                status="CLOSED",
                pnl=12.0,
            )
        )
    totals = authenticated_api_client.get("/stats").json()["realized_pnl_by_currency"]
    assert totals == {"TRY": 0.0, "USDT": None}


def test_currency_totals_and_open_exposure_cover_the_entire_trade_book(authenticated_api_client):
    def row(symbol, market, status="OPEN", direction="BUY", price=100.0, quantity=1.0, pnl=0.0):
        return Trade(
            symbol=symbol,
            market_type=market,
            status=status,
            direction=direction,
            price=price,
            quantity=quantity,
            pnl=pnl,
        )

    with get_session() as session:
        session.add_all([row("BTCUSDT", "Kripto") for _ in range(105)])
        session.add_all(
            [
                row("btcusdt", "Kripto", direction="SELL", price=130.0, quantity=2.0),
                row("BTCUSDT", "Kripto", quantity=0),
                row("ETHTRY", "Kripto"),
                row("THYAO", "BIST"),
                row("ETHBTC", "Kripto"),
                row("THYAO", "BIST", "CLOSED", pnl=100.0),
                row("ETHTRY", "Kripto", "CLOSED", pnl=25.0),
                row("BTCUSDT", "Kripto", "CLOSED", pnl=-15.0),
                row("BTC/USDT", "Kripto", "CLOSED", pnl=900.0),
            ]
        )

    stats = authenticated_api_client.get("/stats").json()
    assert stats["realized_pnl_by_currency"] == {"TRY": 125.0, "USDT": -15.0}
    response = authenticated_api_client.get("/trades/open-exposure")
    assert response.status_code == 200
    groups = {(group["currency"], group["symbol"]): group for group in response.json()}
    assert groups["USDT", "BTCUSDT"] == {
        "currency": "USDT",
        "symbol": "BTCUSDT",
        "positions": 107,
        "priceable": 106,
        "net_quantity": 103.0,
        "net_cost": 10240.0,
    }
    assert groups["TRY", "ETHTRY"]["priceable"] == 1
    assert groups["TRY", None]["priceable"] == 0
    assert groups[None, None]["positions"] == 1


def test_realized_analytics_orders_by_closure_and_keeps_currencies_separate(
    authenticated_api_client,
):
    start = datetime(2026, 12, 1, 10, 0)
    records = [
        ("THYAO", "BIST", 4, -60, "CLOSED"),
        ("THYAO", "BIST", 2, 100, "CLOSED"),
        ("ASELS", "BIST", 3, 40, "CLOSED"),
        ("THYAO", "BIST", 3, -40, "CLOSED"),
        ("ASELS", "BIST", 5, 30, "CLOSED"),
        ("BTCUSDT", "Kripto", 1, -5, "CLOSED"),
        ("ETHUSDT", "Kripto", 2, 35, "CLOSED"),
        ("BTCUSDT", "Kripto", 3, -8, "CLOSED"),
        ("BTCUSDT", "Kripto", None, -12, "CLOSED"),
        ("BTCUSDT", "Kripto", 6, 700, "OPEN"),
        ("ETHBTC", "Kripto", 2, 800, "CLOSED"),
        ("SOLUSDT", "Kripto", 2, 0, "CLOSED"),
    ]
    with get_session() as session:
        for symbol, market, day, pnl, status in records:
            session.add(
                Trade(
                    symbol=symbol,
                    market_type=market,
                    direction="BUY",
                    price=100,
                    quantity=1,
                    status=status,
                    pnl=pnl,
                    created_at=start,
                    closed_at=start + timedelta(days=day) if day is not None else None,
                )
            )
        session.flush()
        session.execute(text("UPDATE trades SET pnl = NULL WHERE symbol = 'SOLUSDT'"))

    response = authenticated_api_client.get("/trades/analytics")
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["unclassified_trades"] == 1
    try_, usdt = (result["currencies"][currency] for currency in ("TRY", "USDT"))
    assert [point["pnl"] for point in try_["curve"]] == [0, 100, 100, 40, 70]
    assert try_["chart_pnl"] == 70
    assert try_["max_drawdown"] == 60
    assert try_["drawdown_at"] == (start.replace(tzinfo=UTC) + timedelta(days=4)).timestamp() * 1000
    assert try_["symbols"] == [
        {"symbol": "ASELS", "pnl": 70.0, "trades": 2},
        {"symbol": "THYAO", "pnl": 0.0, "trades": 3},
    ]
    assert [point["pnl"] for point in usdt["curve"]] == [0, -5, 30, 22]
    assert usdt["max_drawdown"] == 8
    assert (usdt["closed_trades"], usdt["measured_trades"], usdt["dated_trades"]) == (5, 4, 3)
    assert usdt["symbols"] == [
        {"symbol": "ETHUSDT", "pnl": 35.0, "trades": 1},
        {"symbol": "BTCUSDT", "pnl": -25.0, "trades": 3},
    ]


def test_curve_is_bounded_while_drawdown_uses_all_closed_observations(monkeypatch):
    start = datetime(2025, 1, 1, tzinfo=UTC)
    rows = (
        {
            "currency": "TRY",
            "symbol": "THYAO",
            "closed_at": start + timedelta(minutes=index),
            "pnl": -1000 if index == 501 else 2,
        }
        for index in range(1200)
    )
    monkeypatch.setattr(trade_analytics, "iter_closed_trade_results", lambda: rows)
    result = trade_analytics.get_trade_analytics()["currencies"]
    full = result["TRY"]
    assert full["dated_trades"] == 1200
    assert full["chart_pnl"] == 1398
    assert full["max_drawdown"] == 1000
    assert full["drawdown_at"] == (start + timedelta(minutes=501)).timestamp() * 1000
    assert len(full["curve"]) <= 2 * trade_analytics.MAX_BUCKETS + 3
    assert full["curve"][0]["pnl"] == 0 and full["curve"][-1]["pnl"] == 1398
    assert result["USDT"]["max_drawdown"] is None
    assert result["USDT"]["curve"] == []
