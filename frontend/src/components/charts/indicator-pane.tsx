"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { IChartApi } from "lightweight-charts"
import { EyeOff, Settings2, X } from "lucide-react"
import { IconButton } from "@/components/ui/icon-button"
import { createChartTimeFormatters, type ChartTimeZone } from "@/lib/chart-time"
import type { Candle } from "@/lib/indicators"
import type { WorkerPaneSeriesResult } from "@/lib/types/indicator-worker"
import { normalizeHorzTimeToUnix, chartColors, findNearestSeriesPointByTime, type ActiveIndicator } from "./chart-constants"
import { buildPaneData, paintPaneSeries, syncPaneTimeRange, type PaneData, type PaneSeries } from "./indicator-pane-data"

export interface IndicatorPaneProps {
    indicator: ActiveIndicator
    candles: Candle[]
    precomputedSeries: WorkerPaneSeriesResult | null
    dataScope: string
    onRemove: () => void
    onHide: () => void
    onSettings: () => void
    onCursor: (time: number | null) => void
    mainChartRef: React.RefObject<IChartApi | null>
    hoveredUnixTime: number | null
    timeZone: ChartTimeZone
    showTimeScale: boolean
    onChartReady?: (indicatorId: string, chart: IChartApi | null) => void
}

type Pane = {
    chart: IChartApi
    library: typeof import("lightweight-charts")
}

export function IndicatorPane({
    indicator,
    candles,
    precomputedSeries,
    dataScope,
    onRemove, onHide, onSettings, onCursor,
    mainChartRef,
    hoveredUnixTime,
    timeZone,
    showTimeScale,
    onChartReady,
}: IndicatorPaneProps) {
    const containerRef = useRef<HTMLDivElement>(null)
    const chartRef = useRef<IChartApi | null>(null)
    const seriesRef = useRef<PaneSeries[]>([])
    const paintedRef = useRef<{ scope: string; lines: PaneData["lines"] } | null>(null)
    const [pane, setPane] = useState<Pane | null>(null)
    const [paneHeight, setPaneHeight] = useState(120)
    const drag = useRef<{ pointer: number; y: number; height: number } | null>(null)
    const timeFormatters = useMemo(() => createChartTimeFormatters(timeZone), [timeZone])
    const timeFormattersRef = useRef(timeFormatters)
    const indicatorId = indicator.meta.id
    const data = useMemo(() => buildPaneData(candles, indicatorId, precomputedSeries), [candles, indicatorId, precomputedSeries])
    const hovered = hoveredUnixTime === null ? null : findNearestSeriesPointByTime(data.primary, hoveredUnixTime)

    useEffect(() => {
        timeFormattersRef.current = timeFormatters
        chartRef.current?.applyOptions({
            localization: { locale: "tr-TR", timeFormatter: timeFormatters.timeFormatter },
            timeScale: { tickMarkFormatter: timeFormatters.tickMarkFormatter },
        })
    }, [timeFormatters])

    useEffect(() => {
        const container = containerRef.current
        if (!container) return
        let disposed = false
        let cleanup: (() => void) | undefined

        void import("lightweight-charts").then(library => {
            if (disposed) return
            const { createChart, ColorType, CrosshairMode } = library
            const chart = createChart(container, {
                layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: chartColors.text, fontSize: 10 },
                grid: { vertLines: { color: chartColors.grid }, horzLines: { color: chartColors.grid } },
                width: container.clientWidth,
                height: container.clientHeight,
                rightPriceScale: {
                    borderColor: chartColors.grid,
                    minimumWidth: 64,
                    scaleMargins: { top: 0.22, bottom: 0.16 },
                },
                timeScale: {
                    visible: false,
                    borderColor: chartColors.grid,
                    timeVisible: true,
                    secondsVisible: false,
                    rightOffset: 12,
                    barSpacing: 6,
                    minBarSpacing: 2,
                    tickMarkFormatter: timeFormattersRef.current.tickMarkFormatter,
                },
                localization: { locale: "tr-TR", timeFormatter: timeFormattersRef.current.timeFormatter },
                crosshair: {
                    mode: CrosshairMode.Normal,
                    vertLine: { color: chartColors.crosshair, width: 1, style: 0 },
                    horzLine: { color: chartColors.crosshair, width: 1, style: 0 },
                },
                handleScroll: {
                    mouseWheel: false,
                    pressedMouseMove: false,
                    horzTouchDrag: false,
                    vertTouchDrag: false,
                },
                handleScale: {
                    axisPressedMouseMove: false,
                    mouseWheel: false,
                    pinch: false,
                },
            })
            const resize = () => chart.resize(container.clientWidth, container.clientHeight)
            const observer = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null
            if (observer) observer.observe(container)
            else window.addEventListener("resize", resize)

            chartRef.current = chart
            setPane({ chart, library })
            cleanup = () => {
                if (observer) observer.disconnect()
                else window.removeEventListener("resize", resize)
                chartRef.current = null
                chart.remove()
            }
        })
        return () => {
            disposed = true
            cleanup?.()
        }
    }, [])

    useEffect(() => {
        if (!pane || chartRef.current !== pane.chart) return
        const { chart, library: { LineSeries, HistogramSeries } } = pane
        const colors = chartColors.indicators
        const series: PaneSeries[] = []
        if (indicatorId === "macd") {
            series.push(
                chart.addSeries(LineSeries, { color: colors.macd, lineWidth: 2 }),
                chart.addSeries(LineSeries, { color: colors.macdSignal, lineWidth: 2 }),
                chart.addSeries(HistogramSeries, { color: colors.macdHistogram }),
            )
        } else if (indicatorId === "rsi" || indicatorId === "wr" || indicatorId === "cci") {
            series.push(chart.addSeries(LineSeries, { color: colors[indicatorId], lineWidth: 2, priceScaleId: "right" }))
        }
        const levels = indicatorId === "rsi" ? [30, 70] : indicatorId === "wr" ? [-80, -20] : indicatorId === "cci" ? [-100, 100] : []
        levels.forEach(price => series[0]?.createPriceLine({
            price, color: "#94a3b8aa", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "",
        }))
        seriesRef.current = series
        paintedRef.current = null
        return () => {
            if (chartRef.current === chart) series.forEach(item => chart.removeSeries(item))
            seriesRef.current = []
            paintedRef.current = null
        }
    }, [pane, indicatorId])

    useEffect(() => {
        if (!pane || chartRef.current !== pane.chart) return
        pane.chart.applyOptions({
            height: paneHeight,
            rightPriceScale: { scaleMargins: { top: 0.22, bottom: showTimeScale ? 0.2 : 0.16 } },
            timeScale: { visible: showTimeScale },
        })
    }, [pane, paneHeight, showTimeScale])

    useEffect(() => {
        if (!pane || chartRef.current !== pane.chart) return
        const previous = paintedRef.current
        seriesRef.current.forEach((series, i) => {
            paintPaneSeries(series, previous?.scope === dataScope ? previous.lines[i] : undefined, data.lines[i])
        })
        paintedRef.current = { scope: dataScope, lines: data.lines }
        syncPaneTimeRange(mainChartRef.current, pane.chart)
    }, [pane, indicatorId, data, dataScope, mainChartRef])

    useEffect(() => {
        if (!pane || chartRef.current !== pane.chart) return
        onChartReady?.(indicator.id, pane.chart)
        return () => onChartReady?.(indicator.id, null)
    }, [pane, indicator.id, onChartReady])

    useEffect(() => {
        if (indicator.color && pane && seriesRef.current[0]) seriesRef.current[0].applyOptions({ color: indicator.color })
    }, [pane, indicatorId, indicator.color])
    useEffect(() => {
        if (!pane || chartRef.current !== pane.chart) return
        const move: Parameters<IChartApi["subscribeCrosshairMove"]>[0] = event => {
            if (event.sourceEvent) onCursor(normalizeHorzTimeToUnix(event.time))
        }
        const container = containerRef.current
        const leave = () => onCursor(null)
        container?.addEventListener("pointerleave", leave)
        pane.chart.subscribeCrosshairMove(move)
        return () => {
            container?.removeEventListener("pointerleave", leave)
            if (chartRef.current === pane.chart) pane.chart.unsubscribeCrosshairMove(move)
        }
    }, [pane, onCursor])

    useEffect(() => {
        if (!pane || !seriesRef.current[0]) return
        const frame = window.requestAnimationFrame(() => {
            if (chartRef.current !== pane.chart) return
            const primary = seriesRef.current[0]
            if (hovered && primary) pane.chart.setCrosshairPosition(hovered.value, hovered.rawTime, primary)
            else pane.chart.clearCrosshairPosition()
        })
        return () => window.cancelAnimationFrame(frame)
    }, [pane, indicatorId, hovered])

    return (
        <div className="relative border-t border-border/30">
            <div
                onPointerDown={event => {
                    event.preventDefault()
                    event.currentTarget.setPointerCapture?.(event.pointerId)
                    drag.current = { pointer: event.pointerId, y: event.clientY, height: paneHeight }
                }}
                onPointerMove={event => {
                    const start = drag.current
                    if (start?.pointer !== event.pointerId) return
                    setPaneHeight(Math.max(84, Math.min(360, start.height + event.clientY - start.y)))
                }}
                onLostPointerCapture={() => { drag.current = null }}
                onPointerUp={() => { drag.current = null }}
                onPointerCancel={() => { drag.current = null }}
                className="group relative z-20 h-3 w-full cursor-row-resize touch-none select-none border-y border-border/60 bg-border/50 hover:border-primary/70 hover:bg-primary/25"
                title="Panel yüksekliğini ayarlamak için sürükleyin"
            >
                <div className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/70 group-hover:bg-primary/90" />
            </div>
            <div className="flex items-center justify-between px-4 py-1 bg-muted/10">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">{indicator.meta.shortName} {indicator.params.period}</span>
                    {hovered && (
                        <span className="text-xs font-semibold text-foreground/90 mono-numbers">
                            {hovered.value.toFixed(2)}
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-1">
                <IconButton onClick={onSettings} label={indicator.meta.shortName + " ayarlarını aç"}><Settings2 size={14} /></IconButton>
                <IconButton onClick={onHide} label={indicator.meta.shortName + " panelini gizle"}><EyeOff size={14} /></IconButton>
                <IconButton onClick={onRemove} className="text-muted-foreground hover:text-loss" label={`${indicator.meta.shortName} panelini kaldır`}>
                    <X className="h-3 w-3" />
                </IconButton>
                </div>
            </div>
            <div ref={containerRef} className="w-full overflow-hidden" style={{ height: `${paneHeight}px` }} />
        </div>
    )
}
