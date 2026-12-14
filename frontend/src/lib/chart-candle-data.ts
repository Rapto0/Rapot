import type { Candle } from "@/lib/api/types"
import type { BinanceKline } from "@/lib/binance-ticker-feed"

const NATIVE_PERIODS = new Set(["1m", "5m", "15m", "30m", "1h", "2h", "4h", "8h", "12h", "1d", "3d"])
const INTERVAL_UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 } as const

export function binanceChartInterval(timeframe: string) {
    if (timeframe === "1wk") return "1w"
    if (timeframe === "1mo") return "1M"
    return NATIVE_PERIODS.has(timeframe) ? timeframe : null
}

export function nextKlineOpen(open: number, interval: string) {
    if (interval === "1M") {
        const day = new Date(open)
        return Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1)
    }
    const unit = interval.slice(-1) as keyof typeof INTERVAL_UNIT_MS
    return open + Number(interval.slice(0, -1)) * INTERVAL_UNIT_MS[unit]
}

export function candleOpen(time: string) {
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(time)) {
        return Date.parse(`${time.replace(" ", "T")}Z`)
    }
    return Date.parse(time)
}

export function mergeCandleHistory(previous: readonly Candle[], incoming: readonly Candle[]) {
    const byOpen = new Map<number, Candle>()
    for (const batch of [previous, incoming]) {
        for (const row of batch) {
            const { time, open, high, low, close } = row
            const stamp = candleOpen(time)
            if (Number.isFinite(stamp) && [open, high, low, close].every(Number.isFinite) &&
                low > 0 && low <= Math.min(open, close) && high >= Math.max(open, close)) byOpen.set(stamp, row)
        }
    }
    return [...byOpen].sort(([a], [b]) => a - b).map(([, row]) => row)
}

export function recordChartKline(previous: readonly BinanceKline[], bar: BinanceKline) {
    const last = previous.at(-1)
    if (last && (bar.time < last.time || (bar.time === last.time &&
        (last.isClosed || bar.volume < last.volume)))) return previous
    return bar.time === last?.time ? [...previous.slice(0, -1), bar] : [...previous.slice(-63), bar]
}

export function mergeChartKlines(history: Candle[], bars: readonly BinanceKline[]) {
    if (!history.length || !bars.length) return history
    const first = candleOpen(history[0].time)
    const last = candleOpen(history[history.length - 1].time)
    const live = new Map(bars.filter(bar => bar.time >= first && bar.time <= last).map(bar => [bar.time, bar]))
    const merged = history.map((row) => {
        const update = live.get(candleOpen(row.time))
        return update && (update.isClosed || update.volume >= (row.volume ?? 0)) ? klineCandle(update, row.time) : row
    })
    const calendarDays = /^\d{4}-\d{2}-\d{2}$/.test(history[history.length - 1].time)
    let nextOpen = nextKlineOpen(last, bars[0].interval)
    for (const bar of bars) {
        if (bar.time <= last) continue
        if (bar.time !== nextOpen) break
        const iso = new Date(bar.time).toISOString()
        merged.push(klineCandle(bar, calendarDays ? iso.slice(0, 10) : iso))
        nextOpen = nextKlineOpen(bar.time, bar.interval)
    }
    return merged
}

function klineCandle({ open, high, low, close, volume }: BinanceKline, time: string): Candle {
    return { time, open, high, low, close, volume }
}
