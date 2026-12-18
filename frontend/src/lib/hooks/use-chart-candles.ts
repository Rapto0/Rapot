"use client"

import { useQuery } from "@tanstack/react-query"
import { fetchCandles, type MarketDataSourceMode } from "@/lib/api/market-api"
import { API_BASE_URL, fetchApi } from "@/lib/api/core"

const DEFAULT_HISTORY_LIMIT = 1000

export function useChartCandles(
    symbol: string, market: "BIST" | "Kripto", timeframe: string,
    allowed: boolean, username: string | undefined, expiresAt: number | undefined,
    bistLegacyEnabled = false,
    limit = DEFAULT_HISTORY_LIMIT,
) {
    const capabilities = useQuery({
        queryKey: ["market-capabilities", username, expiresAt],
        queryFn: ({signal}) => fetchApi<{BIST: {entitlement: string; native_timeframes: string[]}}>(
            API_BASE_URL + "/market/capabilities", {signal}),
        enabled: allowed && market === "BIST",
        staleTime: 300_000,
    })
    const source: MarketDataSourceMode = market === "BIST" && bistLegacyEnabled ? "legacy" : "default"
    const cachedDailySupported = /^(?:[1-6]d|[1-3]wk|[12]mo)$/.test(timeframe)
    const historySupported = allowed && (market === "Kripto" || source === "legacy" ||
        cachedDailySupported || Boolean(capabilities.data?.BIST.native_timeframes.includes(timeframe)))
    const selection = source === "legacy"
        ? [symbol, market, timeframe, username, expiresAt, source]
        : [symbol, market, timeframe, username, expiresAt]
    const history = useQuery({
        queryKey: ["chart-candles", ...selection, limit],
        queryFn: ({ signal }) => fetchCandles(symbol, market, timeframe, limit, source === "legacy" ? { signal, source } : { signal }),
        enabled: historySupported,
        staleTime: limit === DEFAULT_HISTORY_LIMIT ? 0 : 60_000,
        refetchInterval: market === "Kripto" ? 60_000 : source === "legacy" ? false : cachedDailySupported ? 120_000 : false,
        refetchOnWindowFocus: source !== "legacy",
        refetchOnReconnect: source !== "legacy",
        retry: false,
    })
    let bistStatus = "BIST kaynağı denetleniyor"
    if (capabilities.isError) bistStatus = "BIST kaynak bilgisi alınamadı"
    else if (capabilities.data) {
        bistStatus = capabilities.data.BIST.entitlement === "unavailable"
            ? cachedDailySupported ? "BIST · kayıtlı günlük mumlar" : "BIST · gün içi kaynak yapılandırılmadı"
            : historySupported ? "EOD · Gün sonu mumları" : "EOD · Kaynak yalnız günlük mum sunuyor"
    }
    if (source === "legacy") bistStatus = "Gecikmeli günlük veri"
    return { history, historySupported, bistStatus, source, scope: JSON.stringify(selection) }
}
