"use client"

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react"
import { MoveUpRight } from "lucide-react"
import type { IChartApi, ISeriesApi, Time } from "lightweight-charts"
import { useBinanceTickerFeed } from "@/lib/hooks/use-binance-ticker"
import { candleOpen, chartBarEnd, chartMetadata, mergeCandleHistory, withChartPrice } from "@/lib/chart-candle-data"
import { marketDataLabel } from "@/lib/market-data-label"
import { candleAtCursor, type ChartCursorSync } from "@/lib/chart-comparison"
import { paintPriceBars, type PriceBar } from "@/lib/chart-price-series"
import { chartTimeZone, createChartTimeFormatters } from "@/lib/chart-time"
import { useChartCandles } from "@/lib/hooks/use-chart-candles"
import { cn } from "@/lib/utils"
import { ChartDataError } from "./chart-data-error"
import { BIST_ALLOWED_TIMEFRAMES, chartColors, formatTime, normalizeHorzTimeToUnix, TIMEFRAME_CATEGORIES, type MarketType } from "./chart-constants"

export interface ComparisonInstrument { symbol: string; market: MarketType }
export interface ChartComparisonPanelProps {
    bistLegacyEnabled?: boolean
    panel: number
    instrument: ComparisonInstrument
    linked: boolean
    timeframe: string
    onInstrumentChange: (instrument: ComparisonInstrument | null) => void
    onTimeframeChange: (timeframe: string) => void
    onPromote: (instrument: ComparisonInstrument, timeframe: string) => void
    catalogs: { bist: readonly string[]; crypto: readonly string[] }
    session: { username: string; expiresAt: number } | null
    cursor: ChartCursorSync
    heightClass: string
}

type ComparisonBar = PriceBar & { openAt: number }
type PriceChart = { chart: IChartApi; series: ISeriesApi<"Candlestick"> }
const COMPARISON_LIMIT = 240
const EMPTY_BARS: ComparisonBar[] = []
const compactInput = "min-h-9 min-w-0 rounded border border-border bg-input px-2 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-primary"

function ComparisonSymbolForm({ panel, instrument, catalogs, onChange }: {
    panel: number
    instrument: ComparisonInstrument
    catalogs: ChartComparisonPanelProps["catalogs"]
    onChange: (instrument: ComparisonInstrument) => void
}) {
    const listId = useId()
    const [market, setMarket] = useState(instrument.market)
    const [symbol, setSymbol] = useState(instrument.symbol)
    const [error, setError] = useState(false)
    const search = symbol.trim().toUpperCase()
    const matches = useMemo(() => (market === "BIST" ? catalogs.bist : catalogs.crypto)
        .filter(code => code.startsWith(search)).slice(0, 16), [catalogs, market, search])

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!/^[A-Z0-9]{1,32}$/.test(search)) { setError(true); return }
        setError(false)
        onChange({ symbol: search, market })
    }

    return (
        <form onSubmit={submit} className="flex min-w-0 flex-wrap items-center gap-1.5">
            <select value={market} aria-label={`${panel}. grafik piyasası`} className={compactInput}
                onChange={(event) => { setMarket(event.target.value as MarketType); setSymbol(""); setError(false) }}>
                <option value="BIST">BIST</option>
                <option value="Kripto">Kripto</option>
            </select>
            <input list={listId} value={symbol} aria-label={`${panel}. grafik sembolü`} aria-invalid={error}
                maxLength={32} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                className={cn(compactInput, "w-24 text-base sm:w-28 sm:text-xs")} placeholder={market === "BIST" ? "THYAO" : "BTCUSDT"}
                onChange={(event) => { setSymbol(event.target.value); setError(false) }} />
            <datalist id={listId}>{matches.map(code => <option key={code} value={code} />)}</datalist>
            <button type="submit" className={cn(compactInput, "bg-transparent hover:bg-muted")} aria-label={`${panel}. grafikte sembolü uygula`}>Uygula</button>
            {error && <span role="alert" className="basis-full text-xs text-loss">Sembolü harf ve rakamla yazın.</span>}
        </form>
    )
}

export function ChartComparisonPanel({
    panel, instrument, linked, timeframe, onInstrumentChange, onTimeframeChange, onPromote, catalogs, session, cursor, heightClass, bistLegacyEnabled,
}: ChartComparisonPanelProps) {
    const { symbol, market } = instrument
    const { history, bistStatus, historySupported, scope } = useChartCandles(
        symbol, market, timeframe, session !== null, session?.username, session?.expiresAt, bistLegacyEnabled, COMPARISON_LIMIT,
    )
    const feed = useBinanceTickerFeed(market === "Kripto" && historySupported ? [symbol] : [], { paused: !session })
    const stamp = market === "Kripto" && feed.status === "connected" && feed.liveBySymbol[symbol] ? feed.sourceTimeBySymbol[symbol] : undefined
    const price = feed.prices[symbol]?.price
    const containerRef = useRef<HTMLDivElement>(null)
    const previous = useRef<{ scope: string; bars: ComparisonBar[]; timeframe: string } | null>(null)
    const [view, setView] = useState<PriceChart | null>(null)
    const [chartFailed, setChartFailed] = useState(false)
    const timeZone = chartTimeZone(market)
    const formatters = useMemo(() => createChartTimeFormatters(timeZone), [timeZone])
    const candles = useMemo(() => historySupported && history.data
        ? withChartPrice(mergeCandleHistory([], history.data.candles), timeframe, stamp, price)
        : [], [historySupported, history.data, timeframe, stamp, price])
    const bars = useMemo<ComparisonBar[]>(() => candles.map(({ time, open, high, low, close }) => ({
            time: formatTime(time) as Time, openAt: candleOpen(time) / 1000, open, high, low, close,
        })), [candles])

    useEffect(() => {
        const container = containerRef.current
        if (!container) return
        let disposed = false
        let cleanup: (() => void) | undefined
        void import("lightweight-charts").then(({ createChart, CandlestickSeries, ColorType, CrosshairMode }) => {
            if (disposed) return
            const chart = createChart(container, {
                layout: { background: { type: ColorType.Solid, color: chartColors.background }, textColor: chartColors.text, fontSize: 11 },
                grid: { vertLines: { color: chartColors.grid }, horzLines: { color: chartColors.grid } },
                width: container.clientWidth, height: container.clientHeight,
                timeScale: { borderColor: chartColors.grid, timeVisible: true, secondsVisible: false, minBarSpacing: 2, fixLeftEdge: true },
                rightPriceScale: { borderColor: chartColors.grid, minimumWidth: 58 },
                crosshair: { mode: CrosshairMode.Normal, vertLine: { color: chartColors.crosshair }, horzLine: { color: chartColors.crosshair } },
                handleScroll: { vertTouchDrag: false },
            })
            const series = chart.addSeries(CandlestickSeries, {
                upColor: chartColors.bullish, downColor: chartColors.bearish,
                borderUpColor: chartColors.bullish, borderDownColor: chartColors.bearish,
                wickUpColor: chartColors.bullish, wickDownColor: chartColors.bearish,
            })
            const resize = new ResizeObserver(() => {
                if (container.clientWidth > 0 && container.clientHeight > 0) chart.resize(container.clientWidth, container.clientHeight)
            })
            resize.observe(container)
            chart.subscribeCrosshairMove(event => {
                if (event.sourceEvent) cursor.publish(panel, normalizeHorzTimeToUnix(event.time))
            })
            const leave = () => cursor.publish(panel, null)
            container.addEventListener("pointerleave", leave)
            const unsubscribe = cursor.subscribe(panel, (time) => {
                const plot = previous.current
                const bar = time !== null && plot ? candleAtCursor(plot.bars, time, plot.timeframe) : null
                const position = bar ? chart.timeScale().timeToCoordinate(bar.time) : null
                if (bar && position !== null && position >= 0 && position < chart.paneSize(0).width) {
                    chart.setCrosshairPosition(bar.close, bar.time, series)
                } else chart.clearCrosshairPosition()
            })
            cleanup = () => {
                unsubscribe()
                resize.disconnect()
                container.removeEventListener("pointerleave", leave)
                chart.remove()
                previous.current = null
            }
            setView({ chart, series })
        }).catch(() => { if (!disposed) setChartFailed(true) })
        return () => { disposed = true; cleanup?.() }
    }, [cursor, panel])

    useEffect(() => {
        view?.chart.applyOptions({
            localization: { locale: "tr-TR", timeFormatter: formatters.timeFormatter },
            timeScale: { tickMarkFormatter: formatters.tickMarkFormatter },
        })
    }, [formatters, view])

    useEffect(() => {
        if (!view) return
        const last = previous.current
        if (last?.scope !== scope) cursor.publish(panel, null)
        previous.current = { scope, bars, timeframe }
        paintPriceBars(view.series, view.chart.timeScale(), last?.bars ?? EMPTY_BARS, bars, last?.scope === scope)
    }, [bars, cursor, panel, scope, timeframe, view])

    const lastBar = bars.at(-1)
    const currentQuote = lastBar && stamp && price && candles.at(-1)?.forming && stamp >= lastBar.openAt * 1000 && stamp < chartBarEnd(lastBar.openAt * 1000, timeframe)
    const metadata = chartMetadata(history.data, candles.at(-1), currentQuote ? stamp : undefined,
        currentQuote ? feed.receivedAtBySymbol[symbol] : undefined)
    const status = !session ? "Grafik için yönetici oturumu açın."
        : chartFailed ? "Grafik bileşeni yüklenemedi."
        : market === "BIST" ? history.data?.session_end ? "BIST · En az 15 dk gecikmeli"
            : history.data?.source === "bist_intraday_archive" ? "BIST · Seans arşivi"
            : history.data?.source === "bist_archive" ? "BIST · Gün sonu" : bistStatus
        : currentQuote ? "Binance · Son fiyat" : lastBar ? "Binance · Periyodik" : history.isPending ? "Mumlar yükleniyor…" : "Mum verisi yok."
    const periodOptions = TIMEFRAME_CATEGORIES.flatMap(category => category.items)
        .filter(item => market !== "BIST" || BIST_ALLOWED_TIMEFRAMES.has(item.value))

    return (
        <section aria-label={`${panel}. grafik`} className="min-w-0 rounded border border-border/60 bg-background">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 border-b border-border/50 px-2 py-1.5">
                <div className="flex min-w-0 items-center gap-2">
                    <h2 className="truncate text-sm font-semibold" title={symbol}>{symbol}</h2>
                    <button type="button" aria-pressed={linked} aria-label={`${panel}. grafiği ana sembole bağla`}
                        className={cn("min-h-9 shrink-0 rounded px-1.5 text-xs hover:bg-muted", linked ? "text-primary" : "text-muted-foreground")}
                        onClick={() => onInstrumentChange(linked ? instrument : null)}>{linked ? "Ana sembole bağlı" : "Ana sembole bağla"}</button>
                </div>
                <div className="flex items-center gap-1.5">
                    <select aria-label={`${panel}. grafik periyodu`} className={compactInput} value={timeframe}
                        onChange={event => onTimeframeChange(event.target.value)}>
                        {periodOptions.map(item => <option key={item.value} value={item.value}>{item.description}</option>)}
                    </select>
                    <button type="button" aria-label={`${panel}. grafiği ana grafikte aç`} title="Ana grafikte aç"
                        className={cn(compactInput, "grid place-items-center bg-transparent hover:bg-muted")}
                        onClick={() => onPromote(instrument, timeframe)}><MoveUpRight size={14} /></button>
                </div>
                <ComparisonSymbolForm key={`${symbol}:${market}`} panel={panel} instrument={instrument} catalogs={catalogs}
                    onChange={onInstrumentChange} />
            </div>
            {history.isError && lastBar && <ChartDataError mode="refresh" message="Karşılaştırma mumları alınamadı."
                fetching={history.isFetching} onRetry={() => void history.refetch()} />}
            <div className={cn("relative min-h-0 min-w-0 overflow-hidden", heightClass)}>
                <div ref={containerRef} className="h-full w-full" />
                {history.isError && !lastBar ? <ChartDataError mode="fatal" message="Karşılaştırma mumları alınamadı."
                    fetching={history.isFetching} onRetry={() => void history.refetch()} />
                    : (!lastBar || !view) && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background/80 px-3 text-center text-xs text-muted-foreground">{status}</div>}
            </div>
            <div className="flex flex-wrap justify-between gap-1 border-t border-border/30 px-2 py-1.5 text-xs text-muted-foreground">
                <span>{status}</span>
                {metadata && <span className="basis-full break-words">{marketDataLabel(metadata)}</span>}
                {lastBar && <span className="mono-numbers">{lastBar.close.toLocaleString("tr-TR", { maximumFractionDigits: 6 })} {market === "BIST" ? "TRY" : "USDT"} · {bars.length} mum</span>}
            </div>
        </section>
    )
}
