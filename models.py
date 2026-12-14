"""
SQLAlchemy ORM Modelleri
Sinyal, trade, tarama geçmişi ve bot istatistikleri için veritabanı modelleri.
"""

import enum

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import DeclarativeBase, relationship

from infrastructure.time import utc_now_naive


class Base(DeclarativeBase):
    """SQLAlchemy declarative base."""

    pass


class AdvancedAlarmWatchlist(Base):
    """Persistent private membership, independent of browser storage."""

    __tablename__ = "advanced_alarm_watchlists"
    id = Column(String(36), primary_key=True)
    owner = Column(String(80), nullable=False, index=True)
    name = Column(String(80), nullable=False)
    symbols_json = Column(Text, nullable=False)
    revision = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime, nullable=False, default=utc_now_naive)
    updated_at = Column(DateTime, nullable=False, default=utc_now_naive)


class AdvancedAlarmRule(Base):
    """Versioned rules with no automatic expiry; legacy alarm tables remain separate."""

    __tablename__ = "advanced_alarm_rules"
    id = Column(String(36), primary_key=True)
    owner = Column(String(80), nullable=False, index=True)
    name = Column(String(80), nullable=False)
    category = Column(String(16), nullable=False, index=True)
    scope = Column(String(16), nullable=False)
    watchlist_id = Column(String(36), nullable=True, index=True)
    symbols_json = Column(Text, nullable=False)
    condition_json = Column(Text, nullable=False)
    timeframe = Column(String(8), nullable=False)
    trigger = Column(String(16), nullable=False)
    mode = Column(String(16), nullable=False)
    cooldown_seconds = Column(Integer, nullable=False, default=60)
    enabled = Column(Boolean, nullable=False, default=True)
    notify_telegram = Column(Boolean, nullable=False, default=False)
    revision = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime, nullable=False, default=utc_now_naive)
    updated_at = Column(DateTime, nullable=False, default=utc_now_naive)
    last_triggered_at = Column(DateTime, nullable=True)
    last_error = Column(String(240), nullable=True)
    deleted_at = Column(DateTime, nullable=True, index=True)


class AdvancedAlarmState(Base):
    """Only meaningful state transitions are checkpointed; quote ticks stay in memory."""

    __tablename__ = "advanced_alarm_states"
    rule_id = Column(String(36), primary_key=True)
    revision = Column(Integer, primary_key=True)
    symbol = Column(String(25), primary_key=True)
    market_type = Column(String(10), primary_key=True)
    observation_id = Column(String(160), nullable=True)
    continuity_id = Column(String(160), nullable=True)
    matched = Column(Boolean, nullable=True)
    ready = Column(Boolean, nullable=False, default=False)
    last_bar = Column(String(64), nullable=True)
    last_triggered_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=False, default=utc_now_naive)


class AdvancedAlarmEvent(Base):
    """Durable notification outbox. Failed deliveries remain visible."""

    __tablename__ = "advanced_alarm_events"
    id = Column(Integer, primary_key=True, autoincrement=True)
    owner = Column(String(80), nullable=False, index=True)
    rule_id = Column(String(36), nullable=False, index=True)
    revision = Column(Integer, nullable=False)
    rule_name = Column(String(80), nullable=False)
    category = Column(String(16), nullable=False)
    symbol = Column(String(25), nullable=False)
    market_type = Column(String(10), nullable=False)
    timeframe = Column(String(10), nullable=True)
    observation_id = Column(String(160), nullable=False)
    value = Column(Float, nullable=True)
    values_json = Column(Text, nullable=False, default="{}")
    bar_time = Column(String(64), nullable=True)
    observed_at = Column(String(64), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utc_now_naive, index=True)
    delivery_status = Column(String(20), nullable=False)
    delivery_attempts = Column(Integer, nullable=False, default=0)
    next_attempt_at = Column(DateTime, nullable=True)
    delivery_error = Column(String(240), nullable=True)
    __table_args__ = (
        UniqueConstraint(
            "rule_id",
            "revision",
            "symbol",
            "market_type",
            "observation_id",
            name="uq_advanced_alarm_observation",
        ),
        Index("idx_advanced_alarm_delivery", "delivery_status", "next_attempt_at"),
    )


class ServerAlarmRule(Base):
    """Administrator-owned rules evaluated independently of browser sessions."""

    __tablename__ = "server_alarm_rules"

    id = Column(String(36), primary_key=True)
    owner = Column(String(100), nullable=False, index=True)
    name = Column(String(80), nullable=False)
    symbols_json = Column(Text, nullable=False)
    indicator = Column(String(10), nullable=False)
    timeframe = Column(String(5), nullable=False)
    side = Column(String(5), nullable=False)
    threshold = Column(Float, nullable=False)
    mode = Column(String(20), nullable=False)
    enabled = Column(Boolean, nullable=False, default=True)
    notify_telegram = Column(Boolean, nullable=False, default=False)
    revision = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime, nullable=False, default=utc_now_naive)
    updated_at = Column(DateTime, nullable=False, default=utc_now_naive)
    deleted_at = Column(DateTime, nullable=True)
    last_checked_at = Column(DateTime, nullable=True)
    last_triggered_at = Column(DateTime, nullable=True)
    last_error = Column(String(300), nullable=True)


class ServerAlarmSymbolState(Base):
    """Last observed closed bar, durable across worker and browser restarts."""

    __tablename__ = "server_alarm_symbol_states"

    rule_id = Column(String(36), ForeignKey("server_alarm_rules.id"), primary_key=True)
    revision = Column(Integer, primary_key=True)
    symbol = Column(String(25), primary_key=True)
    market_type = Column(String(10), primary_key=True)
    bar_time = Column(DateTime, nullable=False)
    matched = Column(Boolean, nullable=False)


class ServerAlarmEvent(Base):
    """Immutable trigger snapshot with a durable, bounded-retry Telegram outbox."""

    __tablename__ = "server_alarm_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    rule_id = Column(String(36), ForeignKey("server_alarm_rules.id"), nullable=False)
    revision = Column(Integer, nullable=False)
    owner = Column(String(100), nullable=False, index=True)
    rule_name = Column(String(80), nullable=False)
    symbol = Column(String(25), nullable=False)
    market_type = Column(String(10), nullable=False)
    indicator = Column(String(10), nullable=False)
    timeframe = Column(String(5), nullable=False)
    side = Column(String(5), nullable=False)
    value = Column(Float, nullable=False)
    bar_time = Column(DateTime, nullable=False)
    created_at = Column(DateTime, nullable=False, default=utc_now_naive, index=True)
    delivery_status = Column(String(20), nullable=False)
    delivery_error = Column(String(300), nullable=True)
    delivery_attempts = Column(Integer, nullable=False, default=0)
    next_attempt_at = Column(DateTime, nullable=True, index=True)

    __table_args__ = (
        UniqueConstraint(
            "rule_id",
            "revision",
            "symbol",
            "market_type",
            "bar_time",
            name="uq_server_alarm_event_bar",
        ),
    )


# ==================== ENUMS ====================


class SignalType(enum.Enum):
    """Sinyal türü."""

    BUY = "AL"
    SELL = "SAT"


class MarketType(enum.Enum):
    """Piyasa türü."""

    BIST = "BIST"
    CRYPTO = "Kripto"


class StrategyType(enum.Enum):
    """Strateji türü."""

    COMBO = "COMBO"
    HUNTER = "HUNTER"


class TradeStatus(enum.Enum):
    """Trade durumu."""

    OPEN = "OPEN"
    CLOSED = "CLOSED"
    CANCELLED = "CANCELLED"


class TradeDirection(enum.Enum):
    """Trade yönü."""

    BUY = "BUY"
    SELL = "SELL"


# ==================== MODELS ====================


class Signal(Base):
    """
    Sinyal modeli.

    COMBO ve HUNTER stratejilerinden gelen AL/SAT sinyallerini saklar.
    """

    __tablename__ = "signals"

    id = Column(Integer, primary_key=True, autoincrement=True)
    symbol = Column(String(20), nullable=False, index=True)
    market_type = Column(String(10), nullable=False)  # BIST, Kripto
    strategy = Column(String(20), nullable=False)  # COMBO, HUNTER
    signal_type = Column(String(5), nullable=False)  # AL, SAT
    timeframe = Column(String(15), nullable=False)  # 1D, W-FRI, 2W-FRI, 3W-FRI, ME
    score = Column(String(50))  # Örn: "+4/-0" veya "7/7"
    price = Column(Float, default=0.0)
    special_tag = Column(
        String(20), nullable=True, index=True
    )  # BELES, COK_UCUZ, PAHALI, FAHIS_FIYAT
    details = Column(Text)  # JSON string
    created_at = Column(DateTime, default=utc_now_naive, index=True)

    # Relationship
    trades = relationship("Trade", back_populates="signal", lazy="dynamic")

    __table_args__ = (
        Index("idx_signal_lookup", "symbol", "strategy", "timeframe"),
        Index(
            "idx_signals_special_tag_created",
            "special_tag",
            "created_at",
            sqlite_where=text("special_tag IS NOT NULL"),
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<Signal(id={self.id}, symbol='{self.symbol}', "
            f"strategy='{self.strategy}', type='{self.signal_type}')>"
        )

    def to_dict(self) -> dict:
        """Model'i dictionary'ye çevirir."""
        return {
            "id": self.id,
            "symbol": self.symbol,
            "market_type": self.market_type,
            "strategy": self.strategy,
            "signal_type": self.signal_type,
            "timeframe": self.timeframe,
            "score": self.score,
            "price": self.price,
            "special_tag": self.special_tag,
            "details": self.details,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Trade(Base):
    """
    Trade modeli.

    Sinyallere dayalı alım/satım işlemlerini ve PnL takibini sağlar.
    """

    __tablename__ = "trades"

    id = Column(Integer, primary_key=True, autoincrement=True)
    symbol = Column(String(20), nullable=False, index=True)
    market_type = Column(String(10), nullable=False)
    direction = Column(String(5), nullable=False)  # BUY, SELL
    price = Column(Float, nullable=False)  # entry price
    quantity = Column(Float, nullable=False, default=1.0)
    pnl = Column(Float, default=0.0)
    status = Column(String(15), default="OPEN", index=True)  # OPEN, CLOSED, CANCELLED
    signal_id = Column(Integer, ForeignKey("signals.id"), nullable=True)
    created_at = Column(DateTime, default=utc_now_naive)
    closed_at = Column(DateTime, nullable=True)

    # Relationship
    signal = relationship("Signal", back_populates="trades")

    def __repr__(self) -> str:
        return (
            f"<Trade(id={self.id}, symbol='{self.symbol}', "
            f"direction='{self.direction}', status='{self.status}')>"
        )

    def calculate_pnl(self, current_price: float) -> float:
        """
        PnL hesaplar.

        Args:
            current_price: Güncel fiyat

        Returns:
            pnl_amount
        """
        if self.direction == "BUY":
            pnl = (current_price - self.price) * self.quantity
        else:
            pnl = (self.price - current_price) * self.quantity

        return pnl

    def close(self, exit_price: float) -> None:
        """Trade'i kapatır."""
        self.pnl = self.calculate_pnl(exit_price)
        self.status = "CLOSED"
        self.closed_at = utc_now_naive()

    def to_dict(self) -> dict:
        """Model'i dictionary'ye çevirir."""
        return {
            "id": self.id,
            "symbol": self.symbol,
            "market_type": self.market_type,
            "direction": self.direction,
            "price": self.price,
            "quantity": self.quantity,
            "pnl": self.pnl,
            "status": self.status,
            "signal_id": self.signal_id,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "closed_at": self.closed_at.isoformat() if self.closed_at else None,
        }


class Order(Base):
    """
    Exchange order lifecycle modeli.

    Bot yeniden başlatıldığında aktif emirlerin state reconciliation adımlarında kullanılır.
    """

    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, autoincrement=True)
    exchange = Column(String(20), default="binance", nullable=False)
    exchange_order_id = Column(String(64), nullable=True, unique=True, index=True)
    client_order_id = Column(String(64), nullable=True, index=True)
    symbol = Column(String(20), nullable=False, index=True)
    market_type = Column(String(10), nullable=False, index=True)
    side = Column(String(8), nullable=False)  # BUY, SELL
    order_type = Column(String(20), default="MARKET", nullable=False)
    status = Column(String(20), default="NEW", nullable=False, index=True)
    quantity = Column(Float, nullable=False, default=0.0)
    price = Column(Float, nullable=True)
    filled_quantity = Column(Float, nullable=False, default=0.0)
    avg_fill_price = Column(Float, nullable=True)
    raw_payload = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utc_now_naive, index=True)
    updated_at = Column(DateTime, default=utc_now_naive, onupdate=utc_now_naive, index=True)
    closed_at = Column(DateTime, nullable=True)

    __table_args__ = (Index("idx_orders_symbol_status", "symbol", "status"),)

    def __repr__(self) -> str:
        return (
            f"<Order(id={self.id}, symbol='{self.symbol}', side='{self.side}', "
            f"status='{self.status}')>"
        )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "exchange": self.exchange,
            "exchange_order_id": self.exchange_order_id,
            "client_order_id": self.client_order_id,
            "symbol": self.symbol,
            "market_type": self.market_type,
            "side": self.side,
            "order_type": self.order_type,
            "status": self.status,
            "quantity": self.quantity,
            "price": self.price,
            "filled_quantity": self.filled_quantity,
            "avg_fill_price": self.avg_fill_price,
            "raw_payload": self.raw_payload,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "closed_at": self.closed_at.isoformat() if self.closed_at else None,
        }


class ScanHistory(Base):
    """
    Tarama geçmişi modeli.

    Her tarama döngüsünün istatistiklerini saklar.
    """

    __tablename__ = "scan_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    scan_type = Column(String(20), nullable=False)  # BIST, Kripto, Full
    mode = Column(String(10), default="sync")  # sync, async
    symbols_scanned = Column(Integer, default=0)
    signals_found = Column(Integer, default=0)
    errors_count = Column(Integer, default=0)
    status = Column(String(12), default="unknown", server_default="unknown")
    duration_seconds = Column(Float, default=0.0)
    created_at = Column(DateTime, default=utc_now_naive, index=True)

    def __repr__(self) -> str:
        return (
            f"<ScanHistory(id={self.id}, type='{self.scan_type}', "
            f"symbols={self.symbols_scanned}, signals={self.signals_found})>"
        )

    def to_dict(self) -> dict:
        """Model'i dictionary'ye çevirir."""
        return {
            "id": self.id,
            "scan_type": self.scan_type,
            "mode": self.mode or "unknown",
            "symbols_scanned": self.symbols_scanned,
            "signals_found": self.signals_found,
            "errors_count": self.errors_count,
            "status": self.status or "unknown",
            "duration_seconds": self.duration_seconds,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class ResearchWorkspace(Base):
    """Private saved research inputs; never stores provider credentials or results."""

    __tablename__ = "research_workspaces"

    id = Column(String(36), primary_key=True)
    owner = Column(String(80), nullable=False, index=True)
    name = Column(String(80), nullable=False)
    operation = Column(String(80), nullable=False)
    params_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utc_now_naive, nullable=False)
    updated_at = Column(DateTime, default=utc_now_naive, nullable=False)


class BotStat(Base):
    """
    Bot istatistikleri modeli.

    Key-value formatında bot durumu ve ayarlarını saklar.
    """

    __tablename__ = "bot_stats"

    id = Column(Integer, primary_key=True, autoincrement=True)
    stat_name = Column(String(50), nullable=False, unique=True, index=True)
    stat_value = Column(Text, nullable=False)
    updated_at = Column(DateTime, default=utc_now_naive, onupdate=utc_now_naive)

    def __repr__(self) -> str:
        return f"<BotStat(name='{self.stat_name}', value='{self.stat_value}')>"

    def to_dict(self) -> dict:
        """Model'i dictionary'ye çevirir."""
        return {
            "id": self.id,
            "stat_name": self.stat_name,
            "stat_value": self.stat_value,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class AIAnalysis(Base):
    """
    AI Analiz modeli.

    Gemini AI tarafından üretilen teknik analizleri saklar.
    """

    __tablename__ = "ai_analyses"

    id = Column(Integer, primary_key=True, autoincrement=True)
    signal_id = Column(Integer, ForeignKey("signals.id"), nullable=True, index=True)
    symbol = Column(String(20), nullable=False, index=True)
    market_type = Column(String(10), nullable=False)  # BIST, Kripto
    scenario_name = Column(String(50))  # COMBO AL, HUNTER DİP, vb.
    signal_type = Column(String(5))  # AL, SAT
    analysis_text = Column(Text, nullable=False)  # AI tarafından üretilen yorum
    technical_data = Column(Text)  # JSON string - teknik göstergeler
    provider = Column(String(20))
    model = Column(String(100))
    backend = Column(String(50))
    prompt_version = Column(String(50))
    sentiment_score = Column(Integer)
    sentiment_label = Column(String(20))
    confidence_score = Column(Integer)
    risk_level = Column(String(20))
    technical_bias = Column(String(20))
    technical_strength = Column(Integer)
    news_bias = Column(String(20))
    news_strength = Column(Integer)
    headline_count = Column(Integer)
    latency_ms = Column(Integer)
    error_code = Column(String(40))
    created_at = Column(DateTime, default=utc_now_naive, index=True)

    # Relationship
    signal = relationship("Signal", backref="analyses")

    def __repr__(self) -> str:
        return (
            f"<AIAnalysis(id={self.id}, symbol='{self.symbol}', scenario='{self.scenario_name}')>"
        )

    def to_dict(self) -> dict:
        """Model'i dictionary'ye çevirir."""
        return {
            "id": self.id,
            "signal_id": self.signal_id,
            "symbol": self.symbol,
            "market_type": self.market_type,
            "scenario_name": self.scenario_name,
            "signal_type": self.signal_type,
            "analysis_text": self.analysis_text,
            "technical_data": self.technical_data,
            "provider": self.provider,
            "model": self.model,
            "backend": self.backend,
            "prompt_version": self.prompt_version,
            "sentiment_score": self.sentiment_score,
            "sentiment_label": self.sentiment_label,
            "confidence_score": self.confidence_score,
            "risk_level": self.risk_level,
            "technical_bias": self.technical_bias,
            "technical_strength": self.technical_strength,
            "news_bias": self.news_bias,
            "news_strength": self.news_strength,
            "headline_count": self.headline_count,
            "latency_ms": self.latency_ms,
            "error_code": self.error_code,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
