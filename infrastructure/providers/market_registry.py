from domain.market_providers import CandleHistoryPort, ProviderCapabilities, QuoteStreamPort
from infrastructure.binance_market_gateway import market_gateway
from infrastructure.providers.bist_archive import FAST_PERIODS, BistArchive
from infrastructure.providers.bist_cached_history import CachedBistHistory
from infrastructure.providers.eodhd import EodhdBistHistory
from infrastructure.providers.finnhub_calendar import FinnhubCalendar
from infrastructure.providers.market_rights import MarketRights
from infrastructure.providers.twelve_data import TwelveDataBistHistory
from settings import settings

UNAVAILABLE = ProviderCapabilities("unavailable", None, False, False, (), None)
BINANCE_SPOT = ProviderCapabilities(
    "realtime",
    0,
    True,
    True,
    (
        "1m",
        "3m",
        "5m",
        "15m",
        "30m",
        "1h",
        "2h",
        "4h",
        "6h",
        "8h",
        "12h",
        "1d",
        "3d",
        "1w",
        "1M",
    ),
    4,
)


class MarketProviderRegistry:
    def __init__(self, config):
        self.crypto_history: CandleHistoryPort = market_gateway
        self.crypto_quotes: QuoteStreamPort = market_gateway
        self.bist_cache = CachedBistHistory(config.cache_database_path)
        self.rights = MarketRights(
            getattr(config, "market_data_rights", ""),
            synthetic=getattr(config, "app_env", None) == "test",
        )
        self.bist_archive = BistArchive(config.cache_database_path, rights=self.rights)
        self.bist_history = None
        if config.twelvedata_api_key and self.rights.allows(("twelvedata",), "acquire", "display"):
            self.bist_history = TwelveDataBistHistory(config.twelvedata_api_key)
        elif config.eodhd_api_key and self.rights.allows(("eodhd",), "acquire", "display"):
            self.bist_history = EodhdBistHistory(config.eodhd_api_key)
        self.economic_feed = (
            FinnhubCalendar(config.finnhub_api_key) if config.finnhub_api_key else None
        )

    def capabilities(self):
        from time import time

        from infrastructure.providers.bist_cached_history import DAILY_TIMEFRAMES
        from infrastructure.providers.bist_delayed import in_window

        delayed = bool(self.bist_archive.intraday) and in_window(time())

        archive = (
            ProviderCapabilities(
                "delayed_15m" if delayed else "eod",
                900 if delayed else None,
                False,
                False,
                (*DAILY_TIMEFRAMES.values(), "3mo", *FAST_PERIODS),
                None,
            )
            if self.bist_archive.records
            else UNAVAILABLE
        )
        return {
            "Kripto": BINANCE_SPOT,
            "BIST": self.bist_history.capabilities if self.bist_history else archive,
        }

    async def close(self):
        if self.bist_history:
            await self.bist_history.close()
        if self.economic_feed:
            await self.economic_feed.close()


market_providers = MarketProviderRegistry(settings)
