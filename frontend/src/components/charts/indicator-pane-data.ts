import type { IChartApi, ISeriesApi, Time, UTCTimestamp } from "lightweight-charts"
import type { Candle } from "@/lib/indicators"
import type { WorkerPaneSeriesResult, WorkerLinePoint, WorkerHistogramPoint } from "@/lib/types/indicator-worker"
import { deduplicateByTime, formatTime, parseChartTimeToUnix } from "./chart-constants"

type PaneTime = string | UTCTimestamp
type PanePoint = { time: PaneTime; value?: number; color?: string }
export type PaneSeries = ISeriesApi<"Line" | "Histogram">

export interface PaneData {
    lines: PanePoint[][]
    primary: { timeKey: number; rawTime: PaneTime; value: number }[]
}

function asPaneTime(time: string): PaneTime {
    return formatTime(time) as PaneTime
}

function timeKey(time: PaneTime) {
    return typeof time === "number" ? time : parseChartTimeToUnix(time)
}

export function buildPaneData(candles: Candle[], indicatorId: string, result: WorkerPaneSeriesResult | null): PaneData {
    const timeline = deduplicateByTime(candles.map(item => ({ time: asPaneTime(item.time) })))
    const sources = indicatorId === "macd"
        ? result?.kind === "macd" ? [result.macd, result.signal, result.histogram] : [[], [], []]
        : [result?.kind === "line" ? result.line : []]
    const lines = sources.map((source: (WorkerLinePoint | WorkerHistogramPoint)[]) => {
        const values = new Map(source.map(point => [timeKey(asPaneTime(point.time)), point]))
        return timeline.map(({ time }) => {
            const point = values.get(timeKey(time))
            if (!point) return { time }
            return "color" in point ? { time, value: point.value, color: point.color } : { time, value: point.value }
        })
    })
    const primary = lines[0].flatMap(point => point.value === undefined ? [] : [
        { timeKey: timeKey(point.time), rawTime: point.time, value: point.value },
    ])
    return { lines, primary }
}

function samePoint(a: PanePoint, b: PanePoint) {
    return a.time === b.time && a.value === b.value && a.color === b.color
}

function chartPoint(point: PanePoint) {
    // The chart library normalizes date strings by mutating the supplied point.
    return typeof point.time === "string" ? { ...point } : point
}

export function paintPaneSeries(series: PaneSeries, previous: PanePoint[] | undefined, next: PanePoint[]) {
    if (previous?.length && next.length >= previous.length) {
        const last = previous.length - 1
        if (previous[last].time === next[last].time && previous.every((point, index) => index === last || samePoint(point, next[index]))) {
            if (!samePoint(previous[last], next[last])) series.update(chartPoint(next[last]))
            for (let index = last + 1; index < next.length; index++) series.update(chartPoint(next[index]))
            return
        }
    }
    if (previous?.length === 0 && next.length === 0) return
    series.setData(next.map(chartPoint))
}

export function syncPaneTimeRange(main: IChartApi | null, chart: IChartApi) {
    if (!main) return
    const mainScale = main.timeScale()
    const paneScale = chart.timeScale()
    const logicalRange = mainScale.getVisibleLogicalRange()
    if (logicalRange) {
        const current = paneScale.getVisibleLogicalRange()
        if (current?.from !== logicalRange.from || current.to !== logicalRange.to) {
            paneScale.setVisibleLogicalRange(logicalRange)
        }
        return
    }
    const range: { from: Time; to: Time } | null = mainScale.getVisibleRange()
    if (range) paneScale.setVisibleRange(range)
}
