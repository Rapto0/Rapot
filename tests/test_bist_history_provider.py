import httpx
import pytest
from pydantic import SecretStr

from infrastructure.providers.bist_daily import MarketSourceError
from infrastructure.providers.eodhd import EodhdBistHistory
from infrastructure.providers.twelve_data import TwelveDataBistHistory


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "scenario", ["ok", "wrong_exchange", "denied", "quota", "future", "corrupt"]
)
async def test_daily_provider_requires_matching_entitlement_and_valid_bars(scenario):
    provider = TwelveDataBistHistory(SecretStr("fixture"))
    calls = []

    def reply(request):
        calls.append(request.url.path)
        assert "fixture" not in str(request.url)
        assert request.url.params["end_date"] == "2026-11-30"
        bar = {
            "datetime": "2026-11-30",
            "open": "10",
            "high": "12",
            "low": "9",
            "close": "11",
            "volume": "80",
        }
        meta = {"symbol": "THYAO", "interval": "1day", "mic_code": "XIST", "currency": "TRY"}
        if scenario == "wrong_exchange":
            meta["mic_code"] = "XNAS"
        if scenario == "future":
            bar["datetime"] = "2026-12-01"
        if scenario == "corrupt":
            bar["low"] = "13"
        status = {"denied": 403, "quota": 429}.get(scenario, 200)
        return httpx.Response(status, json={"meta": meta, "values": [bar]})

    provider._client = httpx.AsyncClient(
        base_url="https://example.test", transport=httpx.MockTransport(reply)
    )
    try:
        from datetime import UTC, datetime

        cursor = int(datetime(2026, 12, 1, tzinfo=UTC).timestamp() * 1000)
        if scenario == "ok":
            bars = await provider.candles("THYAO", "1d", 1, cursor)
            assert bars[0]["close"] == 11
            assert provider.capabilities.entitlement == "eod"
        else:
            with pytest.raises(MarketSourceError) as error:
                await provider.candles("THYAO", "1d", 1, cursor)
            assert "fixture" not in str(error.value)
        if scenario == "quota":
            with pytest.raises(MarketSourceError):
                await provider.candles("THYAO", "1d", 1, cursor)
        assert len(calls) == 1
    finally:
        await provider.close()


@pytest.mark.asyncio
@pytest.mark.parametrize("mapping", [True, False])
async def test_eodhd_resolves_exchange_once_and_bounds_the_history(monkeypatch, mapping):
    provider = EodhdBistHistory(SecretStr("fixture"))
    calls = []

    async def request(path, params):
        calls.append((path, params))
        if path == "/api/exchanges-list/":
            return [{"Code": "IS", "OperatingMIC": "XIST", "Currency": "TRY" if mapping else "USD"}]
        assert path == "/api/eod/THYAO.IS"
        assert params == {"period": "d", "from": "2026-10-28", "to": "2026-11-30"}
        return [{"date": "2026-11-30", "open": 10, "high": 12, "low": 9, "close": 11, "volume": 80}]

    monkeypatch.setattr(provider, "_request", request)
    if not mapping:
        with pytest.raises(MarketSourceError):
            await provider.candles("THYAO", "1d", 1, 1796083200000)
        assert len(calls) == 1
        return
    for _ in range(2):
        rows = await provider.candles("THYAO", "1d", 1, 1796083200000)
        assert rows[0]["close"] == 11
    assert [path for path, _ in calls].count("/api/exchanges-list/") == 1
