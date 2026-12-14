"use client"

import { useContext, useEffect, useState } from "react"
import { BinanceTickerContext } from "./use-binance-ticker"
import { nextKlineOpen, recordChartKline } from "@/lib/chart-candle-data"
import type { BinanceKline } from "@/lib/binance-ticker-feed"

const NO_KLINES: readonly BinanceKline[] = []
const KLINE_FRESH_MS = 15_000

export function useChartKline(symbol: string, interval: string | null, scope: string) {
    const feed = useContext(BinanceTickerContext)
    const [sample, setSample] = useState<{ scope: string; bars: readonly BinanceKline[]; fresh: boolean } | null>(null)

    useEffect(() => {
        if (!feed || !interval) return
        let timer: number | undefined
        let receivedBars: readonly BinanceKline[] = NO_KLINES
        const markStale = () => {
            window.clearTimeout(timer)
            setSample(value => value?.scope === scope && value.fresh ? { ...value, fresh: false } : value)
        }
        const stop = feed.watchKline({ symbol, interval }, (bar) => {
            if (!bar) { markStale(); return }
            if (nextKlineOpen(bar.time, interval) < Date.now() - KLINE_FRESH_MS) return
            const bars = recordChartKline(receivedBars, bar)
            if (bars === receivedBars) return
            receivedBars = bars
            setSample({ scope, bars, fresh: true })
            window.clearTimeout(timer)
            timer = window.setTimeout(markStale, KLINE_FRESH_MS)
        })
        return () => { stop(); window.clearTimeout(timer) }
    }, [feed, interval, scope, symbol])

    const scoped = interval && sample?.scope === scope ? sample : null
    const bars = scoped?.bars ?? NO_KLINES
    const last = bars.at(-1)
    return {
        bars,
        live: scoped?.fresh === true,
        closesAt: last && !last.isClosed ? nextKlineOpen(last.time, last.interval) : null,
    }
}
