import type { Candle } from "./indicators"
import type { PriceBar } from "./chart-price-series"

export function heikinAshi<T extends PriceBar>(bars: T[]): T[] {
    let previous: T | undefined
    return bars.map(bar => {
        const close = (bar.open + bar.high + bar.low + bar.close) / 4
        const open = previous ? (previous.open + previous.close) / 2 : (bar.open + bar.close) / 2
        previous = { ...bar, open, high: Math.max(bar.high, open), low: Math.min(bar.low, open), close }
        return previous
    })
}

export function volumeStudy(bars: Candle[]) {
    const histogram = []
    const mean = []
    let count = 0, sum = 0
    for (let i = 0; i < bars.length; i++) {
        const { time, volume, close, open } = bars[i]
        if (volume == null || !Number.isFinite(volume) || volume < 0) {
            count = sum = 0
            mean.push({ time })
            continue
        }
        histogram.push({ time, value: volume, color: close >= open ? "#14b8a677" : "#ef444477" })
        sum += volume
        if (++count > 20) sum -= bars[i - 20].volume!
        mean.push(count >= 20 ? { time, value: sum / 20 } : { time })
    }
    return { histogram, mean }
}

export type PriceStudy = { time: string; value?: number }[][]
// Values are aligned to source bars. Missing warmup values are not drawn as zeros.
export function priceStudy(id: string, bars: Candle[], params: Record<string, number>): PriceStudy {
    const n = Math.min(500, Math.max(1, Math.round(params.period || 20)))
    const multiplier = params.multiplier ?? 2
    const channel = id === "bb" || id === "keltner"
    const lines: PriceStudy = channel ? [[], [], []] : [[]]
    let sum = 0, weighted = 0, squares = 0, average = 0, atr = 0, rangeSum = 0
    let totalVolume = 0, traded = 0, missingVolume = -1
    let upper = 0, lower = 0, bullish = false, extreme = 0, sar = 0
    const step = params.step || 0.02
    let acceleration = step
    for (let i = 0; i < bars.length; i++) {
        const { time, high, low, close, volume } = bars[i]
        const prev = bars[i - 1]
        if (id === "vwap") {
            if (volume == null || !Number.isFinite(volume) || volume < 0) missingVolume = i
            else {
                traded += volume * ((high + low + close) / 3)
                totalVolume += volume
            }
            if (i >= n) {
                const first = bars[i - n]
                traded -= (first.volume ?? 0) * ((first.high + first.low + first.close) / 3)
                totalVolume -= first.volume ?? 0
            }
            if (i >= n - 1) lines[0].push(totalVolume > 0 && missingVolume <= i - n ? { time, value: traded / totalVolume } : { time })
            continue
        }
        if (id === "sar") {
            if (!i) continue
            if (i === 1) {
                bullish = close > prev.close
                extreme = bullish ? high : low
                sar = bullish ? prev.low : prev.high
            }
            sar += acceleration * (extreme - sar)
            if (bullish ? low < sar : high > sar) {
                sar = bullish ? Math.max(extreme, high) : Math.min(extreme, low)
                bullish = !bullish
                extreme = bullish ? high : low
                acceleration = step
            } else if (bullish ? high > extreme : low < extreme) {
                extreme = bullish ? high : low
                acceleration = Math.min(params.maximum ?? 0.2, acceleration + step)
            }
            const older = bars[i - 2] ?? prev
            sar = bullish ? Math.min(sar, prev.low, older.low) : Math.max(sar, prev.high, older.high)
            lines[0].push({ time, value: sar })
            continue
        }
        const tr = prev ? Math.max(high, prev.close) - Math.min(low, prev.close) : high - low
        const old = bars[i - n]?.close ?? 0
        weighted += Math.min(i + 1, n) * close - (i >= n ? sum : 0)
        sum += close - old
        squares += close * close - old * old
        average = i ? average + 2 * (close - average) / (n + 1) : close
        rangeSum += tr
        if (i < n - 1) continue
        atr = i === n - 1 ? rangeSum / n : atr + (tr - atr) / n
        let value = average
        if (id === "sma" || id === "bb") value = sum / n
        else if (id === "wma") value = weighted / (n * (n + 1) / 2)
        else if (id === "supertrend") {
            const top = (high + low) / 2 + multiplier * atr
            const bottom = (high + low) / 2 - multiplier * atr
            const first = i === n - 1
            upper = first || top < upper || prev.close > upper ? top : upper
            lower = first || bottom > lower || prev.close < lower ? bottom : lower
            if (!first) bullish = bullish ? close >= lower : close > upper
            value = bullish ? lower : upper
        }
        lines[0].push({ time, value })
        if (channel) {
            const width = multiplier * (id === "bb" ? Math.sqrt(Math.max(0, squares / n - value * value)) : atr)
            lines[1].push({ time, value: value + width })
            lines[2].push({ time, value: value - width })
        }
    }
    return lines
}
