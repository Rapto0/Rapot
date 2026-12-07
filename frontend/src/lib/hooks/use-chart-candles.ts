"use client"

import { useQuery } from "@tanstack/react-query"
import { fetchCandles } from "@/lib/api/market-api"

export function useChartCandles(
    symbol: string, market: "BIST" | "Kripto", timeframe: string,
    allowed: boolean, username: string | undefined, expiresAt: number | undefined,
) {
    const historySupported = allowed && market === "Kripto"
    const selection = [symbol, market, timeframe, username, expiresAt]
    const history = useQuery({
        queryKey: ["chart-candles", ...selection],
        queryFn: ({ signal }) => fetchCandles(symbol, market, timeframe, 1000, { signal }),
        enabled: historySupported,
        refetchInterval: 60_000,
        retry: false,
    })
    return { history, historySupported, scope: JSON.stringify(selection) }
}
