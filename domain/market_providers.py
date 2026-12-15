from dataclasses import dataclass
from typing import Literal, Protocol

BIST_DELAY_SECONDS = 15 * 60


@dataclass(frozen=True, slots=True)
class ProviderCapabilities:
    entitlement: Literal["realtime", "delayed_15m", "eod", "unavailable"]
    delay_seconds: int | None
    volume_verified: bool
    supports_streaming: bool
    native_timeframes: tuple[str, ...]
    rate_limit_rps: float | None


class CandleHistoryPort(Protocol):
    async def candles(
        self, symbol: str, timeframe: str, limit: int, before: int | None = None
    ) -> list[dict]: ...


class QuoteStreamPort(Protocol):
    def metrics(self, symbols: list[str]) -> dict[str, dict]: ...
