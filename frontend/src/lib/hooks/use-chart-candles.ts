"use client"

import { useQuery } from "@tanstack/react-query"
import { fetchCandles, type MarketDataSourceMode } from "@/lib/api/market-api"

export function useChartCandles(
    symbol: string,
    market: "BIST" | "Kripto",
    timeframe: string,
    allowed: boolean,
    username: string | undefined,
    expiresAt: number | undefined,
    bistLegacyEnabled = false,
) {
    const source: MarketDataSourceMode = market === "BIST" && bistLegacyEnabled ? "legacy" : "default"
    const historySupported = allowed && (market === "Kripto" || bistLegacyEnabled)
    const selection = source === "legacy"
        ? [symbol, market, timeframe, username, expiresAt, "legacy"]
        : [symbol, market, timeframe, username, expiresAt]
    const history = useQuery({
        queryKey: ["chart-candles", ...selection],
        queryFn: ({ signal }) =>
            fetchCandles(
                symbol,
                market,
                timeframe,
                1000,
                source === "legacy" ? { signal, source: "legacy" } : { signal }
            ),
        enabled: historySupported,
        refetchInterval: source === "legacy" ? 120_000 : 60_000,
        retry: false,
    })
    return { history, historySupported, source, scope: JSON.stringify(selection) }
}
