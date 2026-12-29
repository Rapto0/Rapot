import type { Candle } from "@/lib/api/types"
import type { BinanceKline } from "@/lib/binance-ticker-feed"

const NATIVE_PERIODS = new Set(["1m", "5m", "15m", "30m", "1h", "2h", "4h", "8h", "12h", "1d"])
const INTERVAL_UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 } as const

export function binanceChartInterval(timeframe: string) {
    if (isDerived(timeframe)) return "1d"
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

export const isDerived = (tf: string) => /^(?:[2-6]d|[23]wk|[23]mo)$/.test(tf)

export function chartBarEnd(open: number, timeframe: string) {
    const date = new Date(open)
    const year = date.getUTCFullYear()
    const count = parseInt(timeframe, 10)
    const january = Date.UTC(year + 1, 0, 1)
    if (timeframe.endsWith("mo")) return Date.UTC(year, date.getUTCMonth() + count, 1)
    if (timeframe.endsWith("wk")) {
        const monday = january + (8 - new Date(january).getUTCDay()) % 7 * INTERVAL_UNIT_MS.d
        return Math.min(open + count * INTERVAL_UNIT_MS.w, monday)
    }
    const next = nextKlineOpen(open, timeframe)
    return timeframe.endsWith("d") ? Math.min(january, next) : next
}

// Tickers only revise the current price. A boundary needs an actual opening bar.
export function withChartPrice(history: Candle[], timeframe: string, stamp?: number, price?: number) {
    const last = history.at(-1)
    if (!last || !stamp || !price || !Number.isFinite(price) || price <= 0) return history
    const open = candleOpen(last.time)
    if (!(stamp >= open && stamp < chartBarEnd(open, timeframe))) return history
    return [...history.slice(0, -1), { ...last, close: price, high: Math.max(last.high, price), low: Math.min(last.low, price) }]
}

function mergeDerived(history: Candle[], bars: readonly BinanceKline[], timeframe: string) {
    const result = history.slice()
    for (const bar of bars) {
        const last = result[result.length - 1]
        const open = candleOpen(last.time)
        const end = chartBarEnd(open, timeframe)
        if (bar.interval !== "1d" || bar.time < open || bar.time > end) continue
        if (bar.time === end) {
            result.push(klineCandle(bar, new Date(end).toISOString().slice(0, 10)))
        } else {
            // REST already includes the developing day's volume. Never count it twice.
            result[result.length - 1] = { ...last, high: Math.max(last.high, bar.high),
                low: Math.min(last.low, bar.low), close: bar.close }
        }
    }
    return result
}

export function mergeChartKlines(history: Candle[], bars: readonly BinanceKline[], timeframe = "") {
    if (!history.length || !bars.length) return history
    if (isDerived(timeframe)) return mergeDerived(history, bars, timeframe)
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
