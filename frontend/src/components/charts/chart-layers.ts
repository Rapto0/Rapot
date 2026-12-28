import type { IChartApi, ISeriesApi, Time } from "lightweight-charts"
import type { Candle } from "@/lib/indicators"
import { volumeStudy, type PriceStudy } from "@/lib/chart-studies"
import { chartColors, formatTime, type ActiveIndicator } from "./chart-constants"

type Library = typeof import("lightweight-charts")
export type ChartKind = "candle" | "hollow" | "heikin" | "ohlc" | "line" | "area"
export type ChartStyle = { kind: ChartKind; mode: 0 | 1 | 2; volume: boolean }
export const chartKinds: Record<ChartKind, string> = {
    candle: "Mum", heikin: "Heikin Ashi", hollow: "Boş Mum", ohlc: "OHLC Çubuk", line: "Çizgi", area: "Alan",
}

export function createPriceSeries(chart: IChartApi, library: Library, kind: ChartKind) {
    const { bullish, bearish } = chartColors
    const color = "#38bdf8"
    if (kind === "line") return chart.addSeries(library.LineSeries, { color, lineWidth: 2 })
    if (kind === "area") return chart.addSeries(library.AreaSeries, { lineColor: color, topColor: "#38bdf852", bottomColor: "#38bdf803", lineWidth: 2 })
    if (kind === "ohlc") return chart.addSeries(library.BarSeries, { upColor: bullish, downColor: bearish })
    return chart.addSeries(library.CandlestickSeries, {
        upColor: kind === "hollow" ? "transparent" : bullish, downColor: bearish,
        borderDownColor: bearish, borderUpColor: bullish, wickDownColor: bearish, wickUpColor: bullish,
    })
}

const chartTime = (time: string) => formatTime(time) as Time
const quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }

export function chartLayers(chart: IChartApi, library: Library) {
    const lines = new Map<string, ISeriesApi<"Line">>()
    let volume: ISeriesApi<"Histogram"> | undefined
    let mean: ISeriesApi<"Line"> | undefined
    return {
        paintVolume(candles: Candle[], display: boolean) {
            if (!display) {
                if (mean) chart.removeSeries(mean)
                if (volume) chart.removeSeries(volume)
                mean = volume = undefined
                return
            }
            const options = { ...quiet, priceScaleId: "volume", priceFormat: { type: "volume" as const } }
            if (!volume) {
                volume = chart.addSeries(library.HistogramSeries, options)
                volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
            }
            mean ??= chart.addSeries(library.LineSeries, { ...options, color: "#fbbf24", lineWidth: 1 })
            const data = volumeStudy(candles)
            volume.setData(data.histogram.map(bar => ({ ...bar, time: chartTime(bar.time) })))
            mean.setData(data.mean.map(point => ({ ...point, time: chartTime(point.time) })))
        },
        paintStudies(indicators: ActiveIndicator[], studies: Record<string, PriceStudy>) {
            const keep = new Set<string>()
            for (const indicator of indicators) {
                studies[indicator.id]?.forEach((points, index) => {
                    const key = indicator.id + "/" + index
                    keep.add(key)
                    const dots = indicator.meta.id === "sar"
                    let line = lines.get(key)
                    if (!line) {
                        line = chart.addSeries(library.LineSeries, {
                            ...quiet, lineWidth: index ? 1 : 2, lineVisible: !dots,
                            pointMarkersVisible: dots, pointMarkersRadius: 2,
                        })
                        lines.set(key, line)
                    }
                    line.applyOptions({ color: indicator.color ?? "#38bdf8" })
                    line.setData(points.map(point => ({ ...point, time: chartTime(point.time) })))
                })
            }
            for (const [key, line] of lines) {
                if (keep.has(key)) continue
                chart.removeSeries(line)
                lines.delete(key)
            }
        },
    }
}
