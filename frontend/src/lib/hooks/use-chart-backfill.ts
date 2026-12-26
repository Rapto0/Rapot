"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { fetchCandles, type MarketDataSourceMode } from "@/lib/api/market-api"
import type { Candle } from "@/lib/api/types"
import { candleOpen, mergeCandleHistory } from "@/lib/chart-candle-data"

const OLDER_PAGE_SIZE = 500
const OLDER_CANDLE_LIMIT = 12000
const EMPTY_HISTORY: Candle[] = []

type BackfillStatus = "ready" | "loading" | "error" | "end" | "limit"
interface Backfill {
    scope: string
    history: Candle[]
    loaded: number
    status: BackfillStatus
}

export function useChartBackfill(symbol: string, market: string, timeframe: string, scope: string, latest?: Candle[], source: MarketDataSourceMode = "default") {
    const [backfill, setBackfill] = useState<Backfill | null>(null)
    const request = useRef<AbortController | null>(null)
    const settledCursor = useRef<number | null>(null)
    useEffect(() => () => {
        request.current?.abort()
        request.current = null
        settledCursor.current = null
    }, [scope])

    const current = backfill?.scope === scope ? backfill : null
    const candles = useMemo(() => mergeCandleHistory(current?.history ?? EMPTY_HISTORY, latest ?? EMPTY_HISTORY),
        [current?.history, latest])
    const status = current?.status ?? "ready"

    const loadOlder = useCallback(async (retry = false) => {
        if (request.current || !candles.length || (status !== "ready" && !(retry && status === "error"))) return
        const before = candleOpen(candles[0].time)
        if (!Number.isSafeInteger(before) || before <= 0 || before === settledCursor.current) return

        const controller = new AbortController()
        request.current = controller
        const prior = current ?? { scope, history: EMPTY_HISTORY, loaded: 0, status: "ready" }
        setBackfill({ ...prior, status: "loading" })
        try {
            const limit = Math.min(OLDER_PAGE_SIZE, OLDER_CANDLE_LIMIT - prior.loaded)
            const page = await fetchCandles(symbol, market, timeframe, limit, { before, signal: controller.signal, ...(source === "legacy" ? { source } : {}) })
            if (controller.signal.aborted) return
            const older = mergeCandleHistory(EMPTY_HISTORY, page.candles).filter(row => candleOpen(row.time) < before).slice(-limit)
            const loaded = prior.loaded + older.length
            settledCursor.current = before
            setBackfill({ scope, loaded, history: older.length ? [...older, ...candles] : prior.history,
                status: !older.length ? "end" : loaded >= OLDER_CANDLE_LIMIT ? "limit" : "ready" })
        } catch {
            if (!controller.signal.aborted) setBackfill({ ...prior, status: "error" })
        } finally {
            if (request.current === controller) request.current = null
        }
    }, [candles, current, market, scope, source, status, symbol, timeframe])

    return { candles, status, loadOlder }
}
