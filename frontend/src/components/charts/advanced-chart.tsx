"use client"

import { useEffect, useEffectEvent, useRef, useState, useCallback, useMemo } from "react"
import { readTerminalPreferences } from "@/lib/terminal-preferences"
import { usePriceTitle } from "@/lib/hooks/use-price-title"
import { chartLinkTimeframe } from "@/lib/chart-route"
import { heikinAshi } from "@/lib/chart-studies"
import { chartKinds, chartLayers, createPriceSeries, type ChartStyle } from "./chart-layers"
import { QuickPriceAlarm } from "./quick-price-alarm"
import dynamic from "next/dynamic"
import { useQuery } from "@tanstack/react-query"
import type { IChartApi, ISeriesApi, LogicalRange, Time } from "lightweight-charts"
import {
    fetchBistSymbols,
    fetchCryptoSymbols,
    fetchTicker,
} from "@/lib/api/client"
import { useBinanceTickerFeed } from "@/lib/hooks/use-binance-ticker"
import { useChartCandles } from "@/lib/hooks/use-chart-candles"
import { useChartBackfill } from "@/lib/hooks/use-chart-backfill"
import { useChartKline } from "@/lib/hooks/use-chart-kline"
import { binanceChartInterval, candleOpen, mergeChartKlines, chartBarEnd, chartMetadata, isDerived, withChartPrice } from "@/lib/chart-candle-data"
import { marketDataLabel, marketTime } from "@/lib/market-data-label"
import { candleAtCursor, ChartCursorSync, type ChartLayout } from "@/lib/chart-comparison"
import { useLastMarketQuote, useMarketSnapshot } from "@/lib/hooks/use-market-snapshot"
import { useSession, useSessionChecked } from "@/lib/hooks/use-session"
import { finiteNumber } from "@/lib/market-feed"
import { MarketDataStatus } from "@/components/market-data-status"
import { paintPriceBars, type PriceBar } from "@/lib/chart-price-series"
import { ChartWatchlistDrawer, type ChartWatchlistSource } from "./chart-watchlist-drawer"
import { hasDisplayableCandles } from "./chart-data-error"
import { BistReferenceChart, useBistReference } from "./bist-reference-chart"
import { ChartCanvasStage } from "./chart-canvas-stage"
import { ChartTopToolbar } from "./chart-top-toolbar"
import { ChartComparisonGrid, comparisonHeight, MultiChartWorkspace, useChartFullscreen } from "./multi-chart-workspace"
import { IndicatorSettingsDialog } from "./indicator-settings-dialog"
import { syncPaneTimeRange } from "./indicator-pane-data"
import { chartTimeZone, createChartTimeFormatters } from "@/lib/chart-time"
import { cn } from "@/lib/utils"
import { ChartWatchlistDialog } from "./chart-watchlist-dialog"
import { useToast } from "@/components/ui/toast"
import { AVAILABLE_INDICATORS } from "@/lib/indicators"
import type { Candle } from "@/lib/api/types"
import type {
    IndicatorWorkerComputeRequest,
    IndicatorWorkerComputeResponse,
    WorkerIndicatorDescriptor,
} from "@/lib/types/indicator-worker"
import { Clock, LineChart } from "lucide-react"
import type { WatchlistAlarmRule } from "@/lib/watchlist-alarms"
import {
    subscribeAlarmRuleStorage,
    updateAlarmRuleStorage,
    type AlarmRuleChange,
} from "@/lib/alarm-rule-storage"
import {
    ACTIVE_WATCHLIST_STORAGE_KEY,
    BIST_ALLOWED_TIMEFRAMES,
    DEFAULT_WATCHLISTS,
    DEV_PERF_ENABLED,
    DEV_PERF_THROTTLE_MS,
    INDICATOR_SETTINGS_STORAGE_KEY,
    TIMEFRAME_CATEGORIES,
    WATCHLIST_PANEL_STORAGE_KEY,
    WATCHLIST_STORAGE_KEY,
    buildMarkerHash,
    chartColors,
    formatTime,
    getDefaultActiveIndicators,
    getTimeframeStepSeconds,
    makeWatchlistId,
    normalizeHorzTimeToUnix,
    parseChartTimeToUnix,
    symbolRow,
    type ActiveIndicator,
    type MarketType,
    type PersistedActiveIndicator,
    type RightUtilityPanelId,
    type SignalMarker,
    type WatchlistDialogState,
    type WatchlistModel,
    type WatchlistRow,
    type WatchlistSymbolRow,
    type WorkerComputationState,
} from "./chart-constants"

const CustomIndicatorPanel = dynamic(
    () => import("@/components/indicators/custom-indicator-panel").then((mod) => mod.CustomIndicatorPanel),
    { ssr: false }
)

const ChartDrawingTools = dynamic(
    () => import("./chart-drawing-tools").then((mod) => mod.ChartDrawingTools),
    { ssr: false }
)

const IndicatorPane = dynamic(
    () => import("./indicator-pane").then((mod) => mod.IndicatorPane),
    { ssr: false }
)

const EMPTY_CANDLES: Candle[] = []
const EMPTY_SYMBOLS: readonly string[] = []
type TimedPriceBar = PriceBar & { openAt: number }
const EMPTY_WORKER_RESULT: WorkerComputationState = {
    requestId: 0, computeMs: 0, studies: {}, panes: {}, overlays: { combo: [], hunter: [] },
}

interface ChartPageProps {
    initialSymbol?: string
    initialMarket?: MarketType
    initialTimeframe?: string
    signals?: SignalMarker[]
    showSignals?: boolean
    showWatchlist?: boolean
}

export function AdvancedChartPage({
    initialSymbol = "THYAO",
    initialMarket = "BIST",
    initialTimeframe,
    signals = [],
    showSignals = true,
    showWatchlist = true,
}: ChartPageProps) {
    const { addToast } = useToast()
    // Basic state
    const [symbol, setSymbol] = useState(initialSymbol)
    const [marketType, setMarketType] = useState<MarketType>(initialMarket)
    const timeFormatters = useMemo(() => createChartTimeFormatters(chartTimeZone(marketType)), [marketType])
    const timeFormattersRef = useRef(timeFormatters)
    const [timeframe, setTimeframe] = useState(initialTimeframe ?? "1d")
    const session = useSession()
    const sessionChecked = useSessionChecked()
    const isBist = marketType === "BIST"
    const isAdmin = Boolean(session?.user.is_admin && !session.user.disabled)
    const bistTimeframes = BIST_ALLOWED_TIMEFRAMES
    const [showSymbolSearch, setShowSymbolSearch] = useState(false)
    const [searchQuery, setSearchQuery] = useState("")
    const { workspaceRef, fullscreen: isFullscreen, toggleFullscreen } = useChartFullscreen()
    const [layout, setLayout] = useState<ChartLayout>("single")
    const [syncCursor, setSyncCursor] = useState(true)
    const [cursor] = useState(() => new ChartCursorSync())
    const chartLayout = isAdmin ? layout : "single"
    const comparisonSize = comparisonHeight(chartLayout, isFullscreen)
    const [bistLegacyEnabled, setBistLegacyEnabled] = useState(false)
    const [showRightPanel, setShowRightPanel] = useState(showWatchlist)
    const [watchlists, setWatchlists] = useState<WatchlistModel[]>(() => DEFAULT_WATCHLISTS)
    const [activeWatchlistId, setActiveWatchlistId] = useState<string>(DEFAULT_WATCHLISTS[0]?.id || "")
    const [showWatchlistSwitcher, setShowWatchlistSwitcher] = useState(false)
    const [showWatchlistMenu, setShowWatchlistMenu] = useState(false)
    const [activeUtilityPanel, setActiveUtilityPanel] = useState<RightUtilityPanelId | null>("alerts")
    const [watchlistsHydrated, setWatchlistsHydrated] = useState(false)
    const [watchlistSource, setWatchlistSource] = useState<ChartWatchlistSource>("server")
    const [watchlistNotice, setWatchlistNotice] = useState<string | null>(null)
    const [watchlistDialog, setWatchlistDialog] = useState<WatchlistDialogState>(null)
    const [watchlistAlarmRules, setWatchlistAlarmRules] = useState<WatchlistAlarmRule[]>([])
    // Indicator state
    const [activeIndicators, setActiveIndicators] = useState<ActiveIndicator[]>(() => getDefaultActiveIndicators())
    const [editingIndicatorId, setEditingIndicatorId] = useState<string | null>(null)
    const [draftIndicatorParams, setDraftIndicatorParams] = useState<Record<string, number>>({})
    const [indicatorStateHydrated, setIndicatorStateHydrated] = useState(false)

    // Drawing interactions are independent of market-data acquisition.
    const [activeTool, setActiveTool] = useState<'none' | 'drawing'>('none')
    const [drawingPanelOpen, setDrawingPanelOpen] = useState(false)
    const [overlayRenderNonce, setOverlayRenderNonce] = useState(0)
    const [hoveredUnixTime, setHoveredUnixTime] = useState<number | null>(null)

    // Chart ready state
    const [chartReady, setChartReady] = useState<ReturnType<typeof chartLayers> | null>(null)
    const [style, setStyle] = useState<ChartStyle>({ kind: "candle", mode: 0, volume: true })
    const [styleReady, setStyleReady] = useState(false)
    const [draftColor, setDraftColor] = useState("#38bdf8")
    const axisPrice = useRef<number | null>(null)
    const axisButton = useRef<HTMLButtonElement>(null)
    const [alarm, setAlarm] = useState<{ scope: string; price: number } | null>(null)
    const { kind, mode, volume } = style

    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const prefs = readTerminalPreferences()
        const market = !params.has("market") && !params.has("symbol") ? prefs.market : initialMarket
        if (!params.has("market") && !params.has("symbol")) {
            setMarketType(market)
            setSymbol(market === "Kripto" ? "BTCUSDT" : "THYAO")
        }
        setTimeframe(chartLinkTimeframe(params.get("tf") ?? params.get("timeframe") ?? prefs.timeframe, market) ?? "1d")
        try {
            const saved = JSON.parse(localStorage.getItem("rapot.chart.style.v1") || "null")
            if (saved && Object.hasOwn(chartKinds, saved.kind) && [0, 1, 2].includes(saved.mode)) {
                setStyle({ kind: saved.kind, mode: saved.mode, volume: saved.volume !== false })
            }
        } catch { /* A blocked storage area must not disable chart controls. */ }
        setStyleReady(true)
    // Preferences are defaults for a new workspace, not navigation overrides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    useEffect(() => {
        if (!styleReady) return
        try { localStorage.setItem("rapot.chart.style.v1", JSON.stringify(style)) } catch { /* memory only */ }
    }, [styleReady, style])
    useEffect(() => {
        if (!styleReady || window.location.pathname !== "/chart") return
        const url = new URL(window.location.href)
        url.searchParams.set("symbol", symbol)
        url.searchParams.set("market", marketType)
        url.searchParams.set("tf", timeframe)
        url.searchParams.delete("timeframe")
        if (url.href !== window.location.href) window.history.replaceState(null, "", url)
    }, [styleReady, symbol, marketType, timeframe])

    // Crosshair data
    const [crosshairData, setCrosshairData] = useState<{
        scope: string
        time: unknown
        open: number
        high: number
        low: number
        close: number
        volume: number | null
    } | null>(null)
    const [workerResult, setWorkerResult] = useState<(WorkerComputationState & { scope: string }) | null>(null)

    // Refs
    const chartContainerRef = useRef<HTMLDivElement>(null)
    const chartInstance = useRef<any>(null)
    const seriesInstance = useRef<any>(null)
    const markersInstance = useRef<any>(null) // v5 markers primitive
    const lastCrosshairUnixRef = useRef<number | null>(null)
    const activeToolRef = useRef<'none' | 'drawing'>('none')
    const lastMarkersHashRef = useRef<string>("")
    const styleRange = useRef<{ scope: string; range: LogicalRange } | null>(null)
    const plottedPriceRef = useRef<{
        series: ISeriesApi<"Candlestick">; scope: string; timeframe: string; bars: TimedPriceBar[]; volumes: Map<number, number | null>
    } | null>(null)
    const lastRouteSelectionRef = useRef<{ symbol: string; market: MarketType; timeframe?: string }>({
        symbol: initialSymbol.trim().toUpperCase(),
        market: initialMarket,
        timeframe: initialTimeframe,
    })
    const indicatorChartsRef = useRef(new Map<string, IChartApi>())
    const overlaySyncRafRef = useRef<number | null>(null)
    const hasProjectedDrawingsRef = useRef(false)
    const indicatorWorkerRef = useRef<Worker | null>(null)
    const latestWorkerRequestIdRef = useRef(0)
    const latestWorkerScopeRef = useRef("")
    const pendingWorkerDispatchTimerRef = useRef<number | null>(null)
    const perfLogRef = useRef<Record<string, number>>({})

    const syncIndicatorPanesToMainRange = useCallback(() => {
        indicatorChartsRef.current.forEach(chart => syncPaneTimeRange(chartInstance.current, chart))
    }, [])

    const registerIndicatorChart = useCallback((id: string, chart: IChartApi | null) => {
        if (chart) indicatorChartsRef.current.set(id, chart)
        else indicatorChartsRef.current.delete(id)
    }, [])

    const showWatchlistToast = useCallback((message: string) => {
        setWatchlistNotice(message)
    }, [])

    const logPerf = useCallback((key: string, payload: Record<string, unknown>) => {
        if (!DEV_PERF_ENABLED) return
        const now = performance.now()
        const last = perfLogRef.current[key] || 0
        if (now - last < DEV_PERF_THROTTLE_MS) return
        perfLogRef.current[key] = now
        console.debug(`[chart-perf] ${key}`, payload)
    }, [])

    const requestOverlayProjectionRefresh = useCallback(() => {
        if (overlaySyncRafRef.current !== null) {
            return
        }
        overlaySyncRafRef.current = window.requestAnimationFrame(() => {
            overlaySyncRafRef.current = null
            setOverlayRenderNonce((value) => value + 1)
        })
    }, [])

    // Keep chart state in sync when route query changes on the same /chart page.
    useEffect(() => {
        const nextSymbol = initialSymbol?.trim().toUpperCase()
        if (!nextSymbol) return

        const previousRouteSelection = lastRouteSelectionRef.current
        if (
            previousRouteSelection.symbol === nextSymbol &&
            previousRouteSelection.market === initialMarket &&
            previousRouteSelection.timeframe === initialTimeframe
        ) {
            return
        }

        lastRouteSelectionRef.current = { symbol: nextSymbol, market: initialMarket, timeframe: initialTimeframe }
        setSymbol(nextSymbol)
        setMarketType(initialMarket)
        if (initialTimeframe) setTimeframe(initialTimeframe)
        setShowSymbolSearch(false)
        setSearchQuery("")
    }, [initialSymbol, initialMarket, initialTimeframe])

    useEffect(() => {
        if (marketType !== "BIST") return
        if (bistTimeframes.has(timeframe)) return
        setTimeframe("1d")
    }, [marketType, timeframe, bistTimeframes])

    useEffect(() => {
        activeToolRef.current = activeTool
    }, [activeTool])

    useEffect(() => {
        cursor.setEnabled(chartLayout !== "single" && syncCursor)
        return () => cursor.setEnabled(false)
    }, [cursor, chartLayout, syncCursor])

    const onDrawingMode = useCallback((active: boolean) => setActiveTool(active ? "drawing" : "none"), [])
    const onDrawingCountChange = useCallback((count: number) => { hasProjectedDrawingsRef.current = count > 0 }, [])

    useEffect(() => () => {
        if (overlaySyncRafRef.current !== null) window.cancelAnimationFrame(overlaySyncRafRef.current)
    }, [])

    useEffect(() => {
        if (!watchlistNotice) return
        const timer = setTimeout(() => setWatchlistNotice(null), 2800)
        return () => clearTimeout(timer)
    }, [watchlistNotice])

    useEffect(() => {
        if (typeof window === "undefined") {
            setWatchlistsHydrated(true)
            return
        }

        try {
            const rawWatchlists = window.localStorage.getItem(WATCHLIST_STORAGE_KEY)
            if (rawWatchlists) {
                const parsed = JSON.parse(rawWatchlists) as unknown
                if (Array.isArray(parsed)) {
                    const restored = parsed
                        .map((candidate): WatchlistModel | null => {
                            if (!candidate || typeof candidate !== "object") return null
                            const item = candidate as Partial<WatchlistModel>
                            if (typeof item.id !== "string" || typeof item.name !== "string") return null
                            const rows = Array.isArray(item.rows)
                                ? item.rows
                                      .map((row): WatchlistRow | null => {
                                          if (!row || typeof row !== "object") return null
                                          const maybeRow = row as Partial<WatchlistRow>
                                          if (maybeRow.kind === "section" && typeof (maybeRow as any).title === "string") {
                                              return {
                                                  kind: "section",
                                                  id: typeof (maybeRow as any).id === "string" ? (maybeRow as any).id : makeWatchlistId((maybeRow as any).title),
                                                  title: (maybeRow as any).title,
                                              }
                                          }
                                          if (
                                              maybeRow.kind === "symbol" &&
                                              typeof (maybeRow as any).rawSymbol === "string" &&
                                              ((maybeRow as any).marketType === "BIST" || (maybeRow as any).marketType === "Kripto")
                                          ) {
                                              return {
                                                  kind: "symbol",
                                                  rawSymbol: (maybeRow as any).rawSymbol.toUpperCase(),
                                                  marketType: (maybeRow as any).marketType,
                                              }
                                          }
                                          return null
                                      })
                                      .filter((row): row is WatchlistRow => row !== null)
                                : []

                            return {
                                id: item.id,
                                name: item.name,
                                alarmsEnabled: item.alarmsEnabled === true,
                                notes: typeof item.notes === "string" ? item.notes : "",
                                rows,
                            }
                        })
                        .filter((item): item is WatchlistModel => item !== null)
                    if (restored.length > 0) {
                        setWatchlists(restored)
                    }
                }
            }

            const storedActiveId = window.localStorage.getItem(ACTIVE_WATCHLIST_STORAGE_KEY)
            if (storedActiveId) {
                setActiveWatchlistId(storedActiveId)
            }

            const storedPanel = window.localStorage.getItem(WATCHLIST_PANEL_STORAGE_KEY)
            if (
                storedPanel === "alerts" ||
                storedPanel === "notes" ||
                storedPanel === "calendar" ||
                storedPanel === "layout" ||
                storedPanel === "help"
            ) {
                setActiveUtilityPanel(storedPanel)
            }

        } catch (error) {
            console.error("Watchlist state could not be restored:", error)
        } finally {
            setWatchlistsHydrated(true)
        }
    }, [])

    useEffect(() => {
        if (!watchlistsHydrated || typeof window === "undefined") return
        window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlists))
        window.localStorage.setItem(ACTIVE_WATCHLIST_STORAGE_KEY, activeWatchlistId)
        if (activeUtilityPanel) {
            window.localStorage.setItem(WATCHLIST_PANEL_STORAGE_KEY, activeUtilityPanel)
        } else {
            window.localStorage.removeItem(WATCHLIST_PANEL_STORAGE_KEY)
        }
    }, [watchlists, activeWatchlistId, activeUtilityPanel, watchlistsHydrated])

    useEffect(() => {
        return subscribeAlarmRuleStorage((result) => {
            if (result.ok) setWatchlistAlarmRules(result.rules)
            else setWatchlistNotice("Alarm kuralları tarayıcıdan okunamadı. Kaydedilmiş veriler değiştirilmedi.")
        })
    }, [])

    useEffect(() => {
        if (watchlists.length === 0) return
        if (!watchlists.some((watchlist) => watchlist.id === activeWatchlistId)) {
            setActiveWatchlistId(watchlists[0].id)
        }
    }, [watchlists, activeWatchlistId])

    useEffect(() => {
        if (typeof window === "undefined") {
            setIndicatorStateHydrated(true)
            return
        }

        try {
            const rawState = window.localStorage.getItem(INDICATOR_SETTINGS_STORAGE_KEY)
            if (!rawState) {
                return
            }

            const parsedState = JSON.parse(rawState) as unknown
            if (!Array.isArray(parsedState)) {
                return
            }

            const restoredIndicators: ActiveIndicator[] = parsedState.slice(0, 24)
                .map((entry): ActiveIndicator | null => {
                    if (!entry || typeof entry !== "object") {
                        return null
                    }

                    const candidate = entry as Partial<PersistedActiveIndicator>
                    if (typeof candidate.id !== "string" || !/^[a-z]+(?::[0-9]+)?$/.test(candidate.id)) {
                        return null
                    }

                    const meta = AVAILABLE_INDICATORS.find((indicator) => indicator.id === candidate.id?.split(":")[0])
                    if (!meta) {
                        return null
                    }

                    const params: Record<string, number> = { ...meta.defaultParams }
                    if (candidate.params && typeof candidate.params === "object") {
                        for (const [key, value] of Object.entries(candidate.params as Record<string, unknown>)) {
                            const schema = meta.paramSchema?.find(item => item.key === key)
                            if (schema && typeof value === "number" && Number.isFinite(value)) {
                                params[key] = Math.min(schema.max, Math.max(schema.min, (schema.step ?? 1) >= 1 ? Math.round(value) : value))
                            }
                        }
                    }

                    return {
                        id: candidate.id,
                        color: /^#[a-f0-9]{6}$/i.test(candidate.color || "") ? candidate.color : undefined,
                        meta,
                        params,
                        visible: candidate.visible !== false,
                    }
                })
                .filter((indicator): indicator is ActiveIndicator => indicator !== null)

            if (restoredIndicators.length > 0 || parsedState.length === 0) {
                setActiveIndicators(restoredIndicators)
            }
        } catch (error) {
            console.error("Indicator settings could not be restored:", error)
        } finally {
            setIndicatorStateHydrated(true)
        }
    }, [])

    useEffect(() => {
        if (!indicatorStateHydrated || typeof window === "undefined") {
            return
        }

        try {
            const stateToPersist: PersistedActiveIndicator[] = activeIndicators.map((indicator) => ({
                id: indicator.id,
                color: indicator.color,
                params: indicator.params,
                visible: indicator.visible,
            }))
            window.localStorage.setItem(INDICATOR_SETTINGS_STORAGE_KEY, JSON.stringify(stateToPersist))
        } catch (error) {
            console.error("Indicator settings could not be saved:", error)
        }
    }, [activeIndicators, indicatorStateHydrated])

    const { history, historySupported, bistStatus, source: chartSource, scope: chartScope } =
        useChartCandles(symbol, marketType, timeframe, isAdmin, session?.user.username, session?.expiresAt, bistLegacyEnabled)
    const {
        data: candlesResponse,
        isError: isCandlesError,
        error: candlesError,
        isFetching: isCandlesFetching,
        refetch: refetchCandles,
    } = history
    const isCandlesLoading = historySupported && history.isPending
    const { candles: candleHistory, status: backfillStatus, loadOlder } = useChartBackfill(
        symbol, marketType, timeframe, chartScope, historySupported ? candlesResponse?.candles : undefined, chartSource, candlesResponse,
    )
    const nativeInterval = historySupported && !isBist ? binanceChartInterval(timeframe) : null
    const kline = useChartKline(symbol, nativeInterval, chartScope)

    const candlesErrorMessage =
        candlesError instanceof Error ? candlesError.message : "Grafik verisi alinamadi."

    // Fetch BIST symbols for search
    const { data: bistSymbols } = useQuery({
        queryKey: ['bist-symbols'],
        queryFn: ({ signal }) => fetchBistSymbols(signal),
        staleTime: 300000,
        enabled: isAdmin,
    })

    // Fetch all Binance USDT pairs
    const { data: binanceSymbols } = useQuery({
        queryKey: ['binance-symbols'],
        queryFn: async () => (await fetchCryptoSymbols()).symbols,
        staleTime: 3600000,
        enabled: isAdmin,
    })

    // Fetch BIST tickers for watchlist
    const { data: bistTickers, refetch: refetchTickers } = useQuery({
        queryKey: ['watchlist-ticker', session?.user.username, session?.expiresAt],
        queryFn: fetchTicker,
        refetchInterval: 30000,
        enabled: isAdmin && showRightPanel && watchlistSource === "local",
    })

    const activeWatchlistBistSymbolsForQuery = useMemo(() => {
        const activeWatchlistForQuery =
            watchlists.find((watchlist) => watchlist.id === activeWatchlistId) || watchlists[0] || null
        if (!activeWatchlistForQuery) return [] as string[]

        const set = new Set<string>()
        for (const row of activeWatchlistForQuery.rows) {
            if (row.kind === "symbol" && row.marketType === "BIST") {
                set.add(`${row.rawSymbol.toUpperCase()}.IS`)
            }
        }
        return Array.from(set).slice(0, 50)
    }, [watchlists, activeWatchlistId])

    const { data: activeWatchlistBistQuotes, refetch: refetchActiveWatchlistBistQuotes } =
        useMarketSnapshot(isAdmin && showRightPanel && watchlistSource === "local" ? activeWatchlistBistSymbolsForQuery : [],
            undefined, { source: bistLegacyEnabled ? "legacy" : "default" })

    const watchlistCryptoSymbols = useMemo(() => {
        const symbols = new Set<string>()
        for (const list of showRightPanel && watchlistSource === "local" ? watchlists.filter(item => item.id === activeWatchlistId) : []) {
            for (const row of list.rows) {
                if (row.kind === "symbol" && row.marketType === "Kripto") {
                    symbols.add(row.rawSymbol.toUpperCase())
                }
            }
        }
        if (marketType === "Kripto") {
            symbols.add(symbol.toUpperCase())
        }
        return Array.from(symbols)
    }, [watchlists, activeWatchlistId, showRightPanel, watchlistSource, marketType, symbol])

    // Live crypto prices for watchlist
    const cryptoFeed = useBinanceTickerFeed(watchlistCryptoSymbols, {
        paused: !isAdmin,
        flushIntervalMs: 320,
    })
    const cryptoPrices = cryptoFeed.prices

    const sharedStamp = !isBist && isDerived(timeframe) && cryptoFeed.status === "connected" && cryptoFeed.liveBySymbol[symbol]
        ? cryptoFeed.sourceTimeBySymbol[symbol] : undefined
    const sharedPrice = sharedStamp ? cryptoPrices[symbol]?.price : undefined
    const candles = useMemo(() => {
        if (!historySupported) return EMPTY_CANDLES
        const merged = mergeChartKlines(candleHistory, kline.bars, timeframe)
        return withChartPrice(merged, timeframe, sharedStamp, sharedPrice)
    }, [historySupported, candleHistory, kline.bars, timeframe, sharedStamp, sharedPrice])
    const hasFullHistory = candleHistory.length > 0
    const lastCandle = candles.at(-1)
    const liveOpen = kline.bars.at(-1)?.time
    const lastOpen = lastCandle && candleOpen(lastCandle.time)
    const liveCandle = kline.live && lastOpen !== undefined && liveOpen !== undefined &&
        (lastOpen === liveOpen || (isDerived(timeframe) && liveOpen > lastOpen && liveOpen < chartBarEnd(lastOpen, timeframe)))
    const tickerApplied = sharedStamp && lastOpen !== undefined && sharedStamp >= lastOpen &&
        sharedStamp < chartBarEnd(lastOpen, timeframe) && lastCandle?.forming === true
    const metadata = chartMetadata(candlesResponse, lastCandle, tickerApplied ? sharedStamp : undefined,
        tickerApplied ? cryptoFeed.receivedAtBySymbol[symbol] : liveCandle ? kline.bars.at(-1)?.receivedAt : undefined)
    // Query keys include symbol, market, timeframe and session; only this selection's
    // history may keep a failed refresh from covering the chart.
    const hasChartCandles = useMemo(() => hasDisplayableCandles(candles), [candles])
    const calculationCandles = hasFullHistory ? candles : EMPTY_CANDLES
    const workerComputationState = hasFullHistory && workerResult?.scope === chartScope
        ? workerResult : EMPTY_WORKER_RESULT
    const reference = useBistReference({
        allowed: isBist && isAdmin && sessionChecked,
        symbol,
        catalog: bistSymbols?.symbols,
        scope: chartScope,
        hasCandles: hasChartCandles,
        loading: isCandlesLoading,
    })
    const delayedClock = candlesResponse?.session_end ? new Date(candlesResponse.session_end * 1000).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }) : null
    const dataSource = delayedClock ? `BIST · Gecikmeli · ${delayedClock} TSİ`
        : candlesResponse?.source === "bist_intraday_archive" ? `BIST · Seans arşivi · ${candlesResponse.candles.at(-1)?.time.slice(0, 10) ?? ""}`
        : candlesResponse?.source === "bist_historical_trades" ? `Eski işlem · ${candlesResponse.candles.at(-1)?.time ?? "2015–2021"}`
        : candlesResponse?.source === "bist_archive" ? `BIST · Gün sonu · ${candlesResponse.last_session ?? candlesResponse.candles.at(-1)?.time ?? "Arşiv"}`
        : candlesResponse?.source === "bist_yahoo_local_cache" ? "BIST · kayıtlı günlük mumlar (Yahoo Finance)"
        : chartSource === "legacy" ? "Gecikmeli günlük veri"
        : candlesResponse ? `${candlesResponse.source} · ${candlesResponse.entitlement ?? "UNCONFIGURED"}`
        : isBist ? bistStatus : "Binance · Mum verisi bekleniyor"
    const candleStatus = !sessionChecked ? "Oturum kontrol ediliyor…"
        : liveCandle ? "Canlı mum · Binance"
        : isCandlesError ? hasChartCandles ? "Yenileme başarısız · son mumlar gösteriliyor" : "Veri alınamadı"
        : isCandlesFetching ? "Güncelleniyor"
        : isBist ? dataSource : nativeInterval ? "Son kayıt · canlı mum bekleniyor" : "Periyodik veri"

    const signalsSignature = useMemo(() => {
        if (!showSignals || signals.length === 0) return "signals-off"
        const first = signals[0]
        const last = signals[signals.length - 1]
        return `${signals.length}:${first.time}:${first.type}:${last.time}:${last.type}`
    }, [signals, showSignals])

    const markerIndicatorSignature = useMemo(() => {
        const tracked = activeIndicators
            .filter((indicator) => indicator.meta.id === "combo" || indicator.meta.id === "hunter")
            .map((indicator) => {
                const params = Object.entries(indicator.params)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([key, value]) => `${key}=${value}`)
                    .join(",")
                return `${indicator.id}:${indicator.visible ? "1" : "0"}:${params}`
            })
            .sort()
        return tracked.join("|")
    }, [activeIndicators])

    const workerIndicators = useMemo<WorkerIndicatorDescriptor[]>(() => (
        activeIndicators
            .map((indicator) => ({
                id: indicator.meta.id,
                instance: indicator.id,
                params: indicator.params,
                visible: indicator.visible,
                isOverlay: indicator.meta.isOverlay,
            }))
            .sort((a, b) => a.id.localeCompare(b.id))
    ), [activeIndicators])

    const workerIndicatorSignature = useMemo(
        () => workerIndicators
            .map((indicator) => {
                const params = Object.entries(indicator.params)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([key, value]) => `${key}=${value}`)
                    .join(",")
                return `${indicator.id}:${indicator.visible ? "1" : "0"}:${indicator.isOverlay ? "overlay" : "pane"}:${params}`
            })
            .join("|"),
        [workerIndicators]
    )

    const workerOverlaySignature = useMemo(() => {
        const combo = workerComputationState.overlays.combo
        const hunter = workerComputationState.overlays.hunter
        const comboFirst = combo[0]
        const comboLast = combo[combo.length - 1]
        const hunterFirst = hunter[0]
        const hunterLast = hunter[hunter.length - 1]
        return [
            `combo:${combo.length}:${comboFirst?.time || ""}:${comboFirst?.signal || ""}:${comboLast?.time || ""}:${comboLast?.signal || ""}`,
            `hunter:${hunter.length}:${hunterFirst?.time || ""}:${hunterFirst?.signal || ""}:${hunterLast?.time || ""}:${hunterLast?.signal || ""}`,
        ].join("|")
    }, [workerComputationState.overlays.combo, workerComputationState.overlays.hunter])

    useEffect(() => {
        if (typeof window === "undefined") return
        let worker: Worker | null = null
        try {
            worker = new Worker(new URL("../../workers/indicator-worker.ts", import.meta.url), { type: "module" })
            indicatorWorkerRef.current = worker
        } catch (error) {
            console.error("Indicator worker could not be started:", error)
            indicatorWorkerRef.current = null
            return
        }

        worker.onmessage = (event: MessageEvent<IndicatorWorkerComputeResponse>) => {
            const message = event.data
            if (!message || message.type !== "compute-indicators-result") {
                return
            }
            if (message.requestId !== latestWorkerRequestIdRef.current) {
                return
            }
            setWorkerResult({
                scope: latestWorkerScopeRef.current,
                requestId: message.requestId,
                computeMs: message.computeMs,
                panes: message.panes,
                studies: message.studies,
                overlays: message.overlays,
            })
            logPerf("indicator-worker", {
                requestId: message.requestId,
                computeMs: Number(message.computeMs.toFixed(2)),
                paneCount: Object.keys(message.panes).length,
                comboSignals: message.overlays.combo.length,
                hunterSignals: message.overlays.hunter.length,
            })
        }

        worker.onerror = (error) => {
            console.error("Indicator worker error:", error)
        }

        return () => {
            if (pendingWorkerDispatchTimerRef.current !== null) {
                window.clearTimeout(pendingWorkerDispatchTimerRef.current)
                pendingWorkerDispatchTimerRef.current = null
            }
            worker?.terminate()
            indicatorWorkerRef.current = null
        }
    }, [logPerf])

    useEffect(() => {
        if (!indicatorWorkerRef.current) return

        if (pendingWorkerDispatchTimerRef.current !== null) {
            window.clearTimeout(pendingWorkerDispatchTimerRef.current)
            pendingWorkerDispatchTimerRef.current = null
        }

        const requestId = ++latestWorkerRequestIdRef.current
        latestWorkerScopeRef.current = chartScope
        if (!calculationCandles.length) return
        pendingWorkerDispatchTimerRef.current = window.setTimeout(() => {
            const worker = indicatorWorkerRef.current
            if (!worker) return

            const message: IndicatorWorkerComputeRequest = {
                type: "compute-indicators",
                requestId,
                candles: calculationCandles,
                indicators: workerIndicators,
            }
            worker.postMessage(message)
        }, 60)

        return () => {
            if (pendingWorkerDispatchTimerRef.current !== null) {
                window.clearTimeout(pendingWorkerDispatchTimerRef.current)
                pendingWorkerDispatchTimerRef.current = null
            }
        }
    }, [calculationCandles, chartScope, workerIndicators, workerIndicatorSignature])

    // Calculate price info
    const candleClose = candles.at(-1)?.close
    const candlePrice = finiteNumber(candleClose) ? candleClose : undefined
    const prevPrice = candles.at(-2)?.close
    const lastBistPrice = useLastMarketQuote(isBist && isAdmin && candlePrice == null ? `${symbol.toUpperCase()}.IS` : "", chartSource)
    const lastBistPriceTime = timeFormatters.timeFormatter(lastBistPrice?.provider_time)
    const cryptoSymbol = symbol.toUpperCase()
    const cryptoPrice = marketType === "Kripto" ? cryptoPrices[cryptoSymbol]?.price : undefined
    const cryptoTime = cryptoFeed.sourceTimeBySymbol[cryptoSymbol]
    const cryptoPriceTime = cryptoTime ? timeFormatters.timeFormatter(cryptoTime / 1000) : ""
    const cryptoReceivedAt = cryptoFeed.receivedAtBySymbol[cryptoSymbol]
    const cryptoReceivedTime = cryptoReceivedAt ? timeFormatters.timeFormatter(cryptoReceivedAt / 1000) : ""
    const livePrice = cryptoPrice ?? candlePrice ?? lastBistPrice?.value
    const priceChange = finiteNumber(candlePrice) && finiteNumber(prevPrice) && prevPrice > 0
        ? candlePrice - prevPrice : undefined
    const priceChangePercent = priceChange != null && prevPrice
        ? (priceChange / prevPrice) * 100 : lastBistPrice?.change

    const ticker = !isBist ? cryptoPrices[cryptoSymbol] : null
    const hasVolume = useMemo(() => candles.some(c => c.volume != null && Number.isFinite(c.volume)), [candles])
    const showVolume = volume && hasVolume
    usePriceTitle(symbol, livePrice, ticker?.change ?? priceChangePercent)

    // OHLCV display data
    const currentCrosshair = crosshairData?.scope === chartScope ? crosshairData : null
    const displayOHLCV = currentCrosshair ?? candles.at(-1)

    const visibleOverlayIndicators = useMemo(
        () => activeIndicators.filter(ind => ind.meta.isOverlay && ind.visible),
        [activeIndicators]
    )

    const visiblePanelIndicators = useMemo(
        () => activeIndicators.filter(ind => !ind.meta.isOverlay && ind.visible),
        [activeIndicators]
    )

    const showMainTimeScale = !hasFullHistory || visiblePanelIndicators.length === 0
    const showMainTimeScaleRef = useRef(showMainTimeScale)

    // Adding a pane only moves the time axis; keep the populated main series and zoom.
    useEffect(() => {
        showMainTimeScaleRef.current = showMainTimeScale
        chartInstance.current?.applyOptions({
            timeScale: { visible: showMainTimeScale },
            rightPriceScale: { scaleMargins: { top: 0.05, bottom: showVolume ? 0.23 : showMainTimeScale ? 0.05 : 0.2 } },
        })
    }, [showMainTimeScale, showVolume, chartReady])

    useEffect(() => {
        timeFormattersRef.current = timeFormatters
        chartInstance.current?.applyOptions({
            localization: { locale: "tr-TR", timeFormatter: timeFormatters.timeFormatter },
            timeScale: { tickMarkFormatter: timeFormatters.tickMarkFormatter },
        })
    }, [timeFormatters])

    // Create/update chart
    useEffect(() => {
        const container = chartContainerRef.current
        if (!container) return
        let disposed = false
        let cleanup: (() => void) | undefined

        import("lightweight-charts").then(library => {
            const { createChart, ColorType, CrosshairMode } = library
            if (disposed) return
            const chart = createChart(container, {
                layout: {
                    background: { type: ColorType.Solid, color: chartColors.background },
                    textColor: chartColors.text,
                    fontSize: 12,
                },
                grid: {
                    vertLines: { color: chartColors.grid },
                    horzLines: { color: chartColors.grid },
                },
                width: container.clientWidth,
                height: container.clientHeight,
                rightPriceScale: {
                    borderColor: chartColors.grid,
                    // Keep main price labels away from the indicator pane border.
                    scaleMargins: { top: 0.05, bottom: showMainTimeScaleRef.current ? 0.05 : 0.2 },
                    minimumWidth: 64,
                },
                timeScale: {
                    visible: showMainTimeScaleRef.current,
                    borderColor: chartColors.grid,
                    timeVisible: true,
                    secondsVisible: false,
                    rightOffset: 12,
                    barSpacing: 6,
                    minBarSpacing: 2,
                    fixLeftEdge: true,
                    tickMarkFormatter: timeFormattersRef.current.tickMarkFormatter,
                },
                localization: { locale: "tr-TR", timeFormatter: timeFormattersRef.current.timeFormatter },
                crosshair: {
                    mode: CrosshairMode.Normal,
                    vertLine: {
                        color: chartColors.crosshair,
                        width: 1,
                        style: 0,
                        labelBackgroundColor: chartColors.crosshairLabel,
                    },
                    horzLine: {
                        color: chartColors.crosshair,
                        width: 1,
                        style: 0,
                        labelBackgroundColor: chartColors.crosshairLabel,
                    },
                },
                handleScroll: {
                    mouseWheel: true,
                    pressedMouseMove: true,
                    horzTouchDrag: true,
                    vertTouchDrag: true,
                },
                handleScale: {
                    axisPressedMouseMove: true,
                    mouseWheel: true,
                    pinch: true,
                },
                kineticScroll: {
                    mouse: false,
                    touch: true,
                },
            })

            const candlestickSeries = createPriceSeries(chart, library, kind)

            // Crosshair move handler
            chart.subscribeCrosshairMove((param) => {
                // While drawing tools are active, skip crosshair state churn.
                if (activeToolRef.current !== "none") {
                    return
                }

                if (param.point && param.sourceEvent) {
                    const price = candlestickSeries.coordinateToPrice(param.point.y)
                    axisPrice.current = price && price > 0 ? price : null
                    if (axisButton.current) axisButton.current.style.top = Math.max(0, Math.min(container.clientHeight - 32, param.point.y - 14)) + "px"
                }
                const hoverUnix = normalizeHorzTimeToUnix(param.time)
                if (param.sourceEvent) cursor.publish(1, hoverUnix)

                if (hoverUnix === null || !param.seriesData.size) {
                    if (lastCrosshairUnixRef.current !== null) {
                        lastCrosshairUnixRef.current = null
                        setCrosshairData(null)
                    }
                    setHoveredUnixTime((prev) => (prev === null ? prev : null))
                    return
                }

                if (hoverUnix === lastCrosshairUnixRef.current) {
                    return
                }
                lastCrosshairUnixRef.current = hoverUnix
                setHoveredUnixTime((prev) => (prev === hoverUnix ? prev : hoverUnix))

                const plotted = plottedPriceRef.current
                const candleData = plotted ? candleAtCursor(plotted.bars, hoverUnix, plotted.timeframe) : null
                if (plotted && candleData && 'open' in candleData) {
                    setCrosshairData({
                        scope: plotted.scope,
                        time: param.time,
                        open: candleData.open,
                        high: candleData.high,
                        low: candleData.low,
                        close: candleData.close,
                        volume: plotted.volumes.get(hoverUnix) ?? null,
                    })
                } else {
                    setCrosshairData(null)
                }
            })

            chartInstance.current = chart
            seriesInstance.current = candlestickSeries
            setChartReady(chartLayers(chart, library))

            const leave = () => cursor.publish(1, null)
            container.addEventListener("pointerleave", leave)
            const unsubscribeCursor = cursor.subscribe(1, (time) => {
                if (activeToolRef.current !== "none") return
                const plot = plottedPriceRef.current
                const bar = time !== null && plot ? candleAtCursor(plot.bars, time, plot.timeframe) : null
                const position = bar ? chart.timeScale().timeToCoordinate(bar.time) : null
                if (plot && bar && position !== null && position >= 0 && position < chart.paneSize(0).width) {
                    chart.setCrosshairPosition(bar.close, bar.time, candlestickSeries)
                    lastCrosshairUnixRef.current = bar.openAt
                    setHoveredUnixTime(bar.openAt)
                    setCrosshairData({ ...bar, scope: plot.scope, volume: plot.volumes.get(bar.openAt) ?? null })
                } else {
                    chart.clearCrosshairPosition()
                    lastCrosshairUnixRef.current = null
                    setHoveredUnixTime(null)
                    setCrosshairData(null)
                }
            })

            const handleVisibleRangeChange = () => {
                // Skip expensive React re-renders while there are no custom drawings to project.
                if (!hasProjectedDrawingsRef.current) {
                    syncIndicatorPanesToMainRange()
                    return
                }
                syncIndicatorPanesToMainRange()
                requestOverlayProjectionRefresh()
            }
            chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleRangeChange)

            const resizeObserver = new ResizeObserver(() => {
                const { clientWidth, clientHeight } = container
                if (clientWidth > 0 && clientHeight > 0) chart.resize(clientWidth, clientHeight)
            })
            resizeObserver.observe(container)

            cleanup = () => {
                unsubscribeCursor()
                container.removeEventListener("pointerleave", leave)
                chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange)
                resizeObserver.disconnect()
                // Clean up markers primitive
                if (markersInstance.current) {
                    try {
                        markersInstance.current.detach()
                    } catch {
                        // Ignore
                    }
                    markersInstance.current = null
                }
                const range = chart.timeScale().getVisibleLogicalRange()
                if (range && plottedPriceRef.current) styleRange.current = { scope: plottedPriceRef.current.scope, range }
                setChartReady(null)
                chart.remove()
                chartInstance.current = null
                seriesInstance.current = null
                plottedPriceRef.current = null
            }
        })
        return () => {
            disposed = true
            cleanup?.()
        }
    }, [cursor, kind, requestOverlayProjectionRefresh, syncIndicatorPanesToMainRange])

    // Paint prices independently of marker and indicator preparation.
    const paintingPrices = useRef(false)
    useEffect(() => {
        const series = seriesInstance.current as ISeriesApi<"Candlestick"> | null
        const chart = chartInstance.current
        if (!chartReady || !series || !chart) return
        const updateStart = performance.now()
        const previous = plottedPriceRef.current
        const sameSelection = previous?.series === series && previous.scope === chartScope
        if (!sameSelection) {
            cursor.publish(1, null)
            markersInstance.current?.detach()
            markersInstance.current = null
            lastMarkersHashRef.current = ""
            axisPrice.current = null
            lastCrosshairUnixRef.current = null
        }
        const raw: TimedPriceBar[] = candles.map(({ time, open, high, low, close }) => ({
            time: formatTime(time) as Time, openAt: candleOpen(time) / 1000, open, high, low, close,
        }))
        const bars = kind === "heikin" ? heikinAshi(raw) : kind === "line" || kind === "area" ? raw.map(bar => ({ ...bar, value: bar.close })) : raw
        paintingPrices.current = true
        try { paintPriceBars(series, chart.timeScale(), previous?.bars ?? [], bars, sameSelection) }
        finally { paintingPrices.current = false }
        if (styleRange.current?.scope === chartScope && bars.length) chart.timeScale().setVisibleLogicalRange(styleRange.current.range)
        styleRange.current = null
        plottedPriceRef.current = { series, scope: chartScope, timeframe, bars,
            volumes: new Map(candles.map(candle => [candleOpen(candle.time) / 1000, candle.volume])) }
        syncIndicatorPanesToMainRange()
        requestOverlayProjectionRefresh()
        logPerf("main-chart-update", {
            ms: Number((performance.now() - updateStart).toFixed(2)),
            candles: bars.length,
        })
    }, [chartReady, chartScope, candles, cursor, timeframe, kind, logPerf, requestOverlayProjectionRefresh, syncIndicatorPanesToMainRange])

    useEffect(() => {
        if (chartInstance.current) chartReady?.paintVolume(candles, showVolume)
    }, [chartReady, candles, showVolume])
    useEffect(() => {
        if (chartInstance.current) chartReady?.paintStudies(visibleOverlayIndicators, workerComputationState.studies)
    }, [chartReady, visibleOverlayIndicators, workerComputationState.studies])
    useEffect(() => {
        chartInstance.current?.priceScale("right").applyOptions({ mode, autoScale: true })
        requestOverlayProjectionRefresh()
    }, [mode, chartReady, chartScope, requestOverlayProjectionRefresh])

    const onPaneCursor = useCallback((time: number | null) => {
        const plot = plottedPriceRef.current
        const bar = plot && time !== null ? candleAtCursor(plot.bars, time, plot.timeframe) : null
        if (plot && bar) {
            chartInstance.current?.setCrosshairPosition(bar.close, bar.time, plot.series)
            setCrosshairData({ ...bar, scope: plot.scope, volume: plot.volumes.get(bar.openAt) ?? null })
        } else {
            chartInstance.current?.clearCrosshairPosition()
            setCrosshairData(null)
        }
        lastCrosshairUnixRef.current = time
        setHoveredUnixTime(time)
        cursor.publish(1, time)
    }, [cursor])

    const requestChartHistory = useEffectEvent(() => { void loadOlder() })
    useEffect(() => {
        const chart = chartInstance.current
        const container = chartContainerRef.current
        if (!chartReady || !chart || !container) return
        const scale = chart.timeScale()
        let previousStart = scale.getVisibleLogicalRange()?.from
        let lastNavigation = -Infinity
        const startNavigation = () => { lastNavigation = performance.now() }
        const drag = (event: PointerEvent) => {
            if (event.buttons === 0 && event.pointerType !== "touch") return
            startNavigation()
            if (event.movementX > 0 && previousStart !== undefined && previousStart <= 12 && !paintingPrices.current) {
                requestChartHistory()
            }
        }
        const onRange = (range: LogicalRange | null) => {
            const movedLeft = range && previousStart !== undefined && range.from < previousStart
            previousStart = range?.from
            if (movedLeft && range.from <= 12 && !paintingPrices.current && performance.now() - lastNavigation < 1200) {
                requestChartHistory()
            }
        }
        container.addEventListener("pointermove", drag, { passive: true, capture: true })
        container.addEventListener("wheel", startNavigation, { passive: true, capture: true })
        scale.subscribeVisibleLogicalRangeChange(onRange)
        return () => {
            container.removeEventListener("pointermove", drag, true)
            container.removeEventListener("wheel", startNavigation, true)
            if (chartInstance.current === chart) scale.unsubscribeVisibleLogicalRangeChange(onRange)
        }
    }, [chartReady, chartScope])

    useEffect(() => {
        const series = seriesInstance.current
        if (!chartReady || !candles.length || !series) return
        let cancelled = false

        // Dynamic import for v5 markers API
        import("lightweight-charts").then(({ createSeriesMarkers }) => {
            if (cancelled || seriesInstance.current !== series || plottedPriceRef.current?.scope !== chartScope) return

            try {
                // Add signal markers (including Combo/Hunter overlays)
                const shouldSkipHeavyMarkerOps = activeToolRef.current !== "none"
                if (!shouldSkipHeavyMarkerOps) {
                    const markers: Array<{
                        time: string | number
                        position: "belowBar" | "aboveBar"
                        shape: "arrowUp" | "arrowDown"
                        color: string
                        text: string
                        size: number
                    }> = []

                    // Original signals
                    if (showSignals && signals.length > 0) {
                        signals.forEach((signal) => {
                            markers.push({
                                time: formatTime(signal.time),
                                position: signal.type === 'AL' ? 'belowBar' : 'aboveBar',
                                shape: signal.type === 'AL' ? 'arrowUp' : 'arrowDown',
                                color: signal.type === 'AL' ? chartColors.bullish : chartColors.bearish,
                                text: signal.type,
                                size: 2,
                            })
                        })
                    }

                    // Combo overlay markers
                    const comboIndicator = activeIndicators.find(i => i.meta.id === 'combo' && i.visible)
                    if (comboIndicator) {
                        const comboSignals = workerComputationState.overlays.combo
                        comboSignals.forEach((sig) => {
                            const instance = activeIndicators.find(ind => ind.id === sig.instance && ind.visible)
                            if (!instance) return
                            markers.push({
                                time: formatTime(sig.time),
                                position: sig.signal === 'AL' ? 'belowBar' : 'aboveBar',
                                shape: sig.signal === 'AL' ? 'arrowUp' : 'arrowDown',
                                color: instance.color ?? (sig.signal === 'AL' ? '#00e676' : '#ff5252'),
                                text: sig.signal === 'AL' ? 'DİP' : 'SAT',
                                size: 2,
                            })
                        })
                    }

                    // Hunter overlay markers
                    const hunterIndicator = activeIndicators.find(i => i.meta.id === 'hunter' && i.visible)
                    if (hunterIndicator) {
                        const hunterSignals = workerComputationState.overlays.hunter
                        hunterSignals.forEach((sig) => {
                            const instance = activeIndicators.find(ind => ind.id === sig.instance && ind.visible)
                            if (!instance) return
                            markers.push({
                                time: formatTime(sig.time),
                                position: sig.signal === 'AL' ? 'belowBar' : 'aboveBar',
                                shape: sig.signal === 'AL' ? 'arrowUp' : 'arrowDown',
                                color: instance.color ?? (sig.signal === 'AL' ? '#76ff03' : '#ff1744'),
                                text: sig.signal === 'AL' ? 'DİP' : 'TEPE',
                                size: 2,
                            })
                        })
                    }

                    if (seriesInstance.current) {
                        try {
                            // Sort markers by time (required for v5)
                            const sortedMarkers = [...markers].sort((a, b) => {
                                const timeA = typeof a.time === 'number' ? a.time : parseChartTimeToUnix(a.time)
                                const timeB = typeof b.time === 'number' ? b.time : parseChartTimeToUnix(b.time)
                                return timeA - timeB
                            })

                            const nextMarkersHash = buildMarkerHash(sortedMarkers)
                            if (nextMarkersHash !== lastMarkersHashRef.current) {
                                // Remove existing markers primitive if any
                                if (markersInstance.current) {
                                    try {
                                        markersInstance.current.detach()
                                    } catch {
                                        // Ignore detach errors
                                    }
                                    markersInstance.current = null
                                }

                                // Create new markers primitive (v5 API)
                                if (sortedMarkers.length > 0) {
                                    markersInstance.current = createSeriesMarkers(seriesInstance.current, sortedMarkers)
                                }
                                lastMarkersHashRef.current = nextMarkersHash
                            }
                        } catch (e) {
                            console.error('Error setting markers:', e)
                        }
                    }
                }

            } catch (e) {
                console.error("Chart update error:", e)
            }
        })
        return () => { cancelled = true }
    }, [candles.length, signals, showSignals, activeIndicators, chartReady, chartScope, signalsSignature, markerIndicatorSignature, activeTool, workerComputationState.requestId, workerOverlaySignature, workerComputationState.overlays.combo, workerComputationState.overlays.hunter])

    // Add indicator
    const addIndicator = useCallback((indicatorId: string) => {
        const meta = AVAILABLE_INDICATORS.find(i => i.id === indicatorId)
        if (!meta) return
        setActiveIndicators(prev => {
            if (prev.length >= 24) return prev
            let id = indicatorId, index = 1
            while (prev.some(indicator => indicator.id === id)) id = indicatorId + ":" + (++index)
            const color = ["#38bdf8", "#f59e0b", "#c084fc", "#34d399", "#fb7185"][prev.length % 5]
            return [...prev, { id, meta, color, params: { ...meta.defaultParams }, visible: true }]
        })
    }, [])

    // Remove indicator
    const removeIndicator = useCallback((indicatorId: string) => {
        setActiveIndicators(prev => prev.filter(i => i.id !== indicatorId))
        if (editingIndicatorId === indicatorId) {
            setEditingIndicatorId(null)
            setDraftIndicatorParams({})
        }
    }, [editingIndicatorId])

    const toggleIndicatorVisibility = useCallback((indicatorId: string) => {
        setActiveIndicators(prev => prev.map(ind =>
            ind.id === indicatorId ? { ...ind, visible: !ind.visible } : ind
        ))
    }, [])

    const openIndicatorSettings = useCallback((indicatorId: string) => {
        const indicator = activeIndicators.find((ind) => ind.id === indicatorId)
        if (!indicator || !indicator.meta.paramSchema || indicator.meta.paramSchema.length === 0) {
            return
        }
        setEditingIndicatorId(indicatorId)
        setDraftColor(indicator.color ?? "#38bdf8")
        setDraftIndicatorParams({ ...indicator.params })
    }, [activeIndicators])

    const closeIndicatorSettings = useCallback(() => {
        setEditingIndicatorId(null)
        setDraftIndicatorParams({})
    }, [])

    const updateDraftIndicatorParam = useCallback((key: string, value: number) => {
        if (!Number.isFinite(value)) {
            return
        }
        setDraftIndicatorParams(prev => ({ ...prev, [key]: value }))
    }, [])

    const resetDraftIndicatorParams = useCallback(() => {
        const indicator = activeIndicators.find((ind) => ind.id === editingIndicatorId)
        if (!indicator) {
            return
        }
        setDraftIndicatorParams({ ...indicator.meta.defaultParams })
    }, [activeIndicators, editingIndicatorId])

    const applyIndicatorSettings = useCallback(() => {
        if (!editingIndicatorId) {
            return
        }
        setActiveIndicators(prev => prev.map((indicator) => {
            if (indicator.id !== editingIndicatorId) {
                return indicator
            }
            return {
                ...indicator,
                params: { ...indicator.meta.defaultParams, ...draftIndicatorParams },
                color: draftColor,
            }
        }))
        setEditingIndicatorId(null)
        setDraftIndicatorParams({})
    }, [draftIndicatorParams, editingIndicatorId, draftColor])

    // Symbol selection
    const handleSymbolSelect = (sym: string, market: MarketType) => {
        setSymbol(sym)
        setMarketType(market)
        setShowSymbolSearch(false)
        setSearchQuery("")
    }

    // Get current timeframe label
    const currentTimeframeLabel = useMemo(() => {
        for (const cat of TIMEFRAME_CATEGORIES) {
            const found = cat.items.find(tf => tf.value === timeframe)
            if (found) return found.label
        }
        return timeframe
    }, [timeframe])

    const editingIndicator = useMemo(
        () => activeIndicators.find(ind => ind.id === editingIndicatorId) || null,
        [activeIndicators, editingIndicatorId]
    )

    const activeWatchlist = useMemo(
        () => watchlists.find((watchlist) => watchlist.id === activeWatchlistId) || watchlists[0] || null,
        [watchlists, activeWatchlistId]
    )

    const cryptoQuoteMap = useMemo(() => {
        const map = new Map<string, { priceText: string; change: number; status: string; providerTime?: string | null }>()
        for (const [sym, payload] of Object.entries(cryptoPrices)) {
            map.set(sym, {
                status: cryptoFeed.liveBySymbol[sym] ? "Binance · 24 saat" : "Binance · Son kayıt",
                providerTime: marketTime(cryptoFeed.sourceTimeBySymbol[sym]),
                priceText: payload?.price ? payload.price.toFixed(2) : "---",
                change: payload?.change ?? Number.NaN,
            })
        }
        return map
    }, [cryptoPrices, cryptoFeed.liveBySymbol, cryptoFeed.sourceTimeBySymbol])

    const bistQuoteMap = useMemo(() => {
        const map = new Map<string, { priceText: string; change: number; status?: string; providerTime?: string | null }>()
        for (const ticker of bistLegacyEnabled ? [] : bistTickers || []) {
            const quote = {
                status: ticker.message || ticker.source || "BIST veri kaynağı yok",
                providerTime: marketDataLabel(ticker, ticker.forming != null),
                priceText: ticker.price?.toFixed(2) || "---",
                change: ticker.changePercent ?? Number.NaN,
            }
            map.set(ticker.symbol.toUpperCase(), quote)
            map.set(ticker.name.toUpperCase(), quote)
        }
        for (const [raw, quote] of Object.entries(activeWatchlistBistQuotes ?? {})) {
            const normalized = raw.endsWith(".IS") ? raw.slice(0, -3) : raw
            const payload = {
                status: quote.message || quote.source || "BIST veri kaynağı yok",
                providerTime: marketDataLabel(quote, quote.forming != null),
                priceText: quote.value?.toFixed(2) ?? "---",
                change: quote.change ?? Number.NaN,
            }
            if (raw) map.set(raw, payload)
            if (normalized) map.set(normalized, payload)
        }
        return map
    }, [bistLegacyEnabled, bistTickers, activeWatchlistBistQuotes])

    const bistSymbolSet = useMemo(
        () => new Set((bistSymbols?.symbols || []).map((s) => s.toUpperCase())),
        [bistSymbols]
    )

    const binanceSymbolSet = useMemo(
        () => new Set((binanceSymbols || []).map((s: string) => s.toUpperCase())),
        [binanceSymbols]
    )

    const activeWatchlistSymbolRows = useMemo(
        () =>
            (activeWatchlist?.rows || []).filter(
                (row): row is WatchlistSymbolRow => row.kind === "symbol"
            ),
        [activeWatchlist]
    )

    const activeWatchlistAlarmRules = useMemo(
        () =>
            watchlistAlarmRules.filter(
                (rule) => (activeWatchlist ? rule.watchlistId === activeWatchlist.id : false)
            ),
        [watchlistAlarmRules, activeWatchlist]
    )



    const updateActiveWatchlist = useCallback(
        (updater: (watchlist: WatchlistModel) => WatchlistModel) => {
            setWatchlists((prev) =>
                prev.map((watchlist) =>
                    watchlist.id === activeWatchlistId ? updater(watchlist) : watchlist
                )
            )
        },
        [activeWatchlistId]
    )

    const parseSymbolInput = useCallback(
        (rawInput: string): WatchlistSymbolRow | null => {
            let input = rawInput.trim().toUpperCase().replace(/\s+/g, "")
            if (!input) return null

            if (input.endsWith("/USD")) {
                input = `${input.replace("/USD", "")}USDT`
            }

            if (input.endsWith(".IS")) {
                return symbolRow(input.replace(".IS", ""), "BIST")
            }

            if (input.endsWith("USDT")) {
                return symbolRow(input, "Kripto")
            }

            if (binanceSymbolSet.has(input)) {
                return symbolRow(input, "Kripto")
            }

            if (binanceSymbolSet.has(`${input}USDT`)) {
                return symbolRow(`${input}USDT`, "Kripto")
            }

            if (bistSymbolSet.has(input)) {
                return symbolRow(input, "BIST")
            }

            return null
        },
        [binanceSymbolSet, bistSymbolSet]
    )

    const handleAddSymbolToWatchlist = useCallback(() => {
        if (!activeWatchlist) {
            showWatchlistToast("Aktif liste olmadan sembol eklenemez.")
            return
        }
        setWatchlistDialog({
            type: "addSymbol",
            value: "",
        })
    }, [activeWatchlist, showWatchlistToast])

    const handleRemoveRowFromWatchlist = useCallback(
        (rowIndex: number) => {
            updateActiveWatchlist((watchlist) => ({
                ...watchlist,
                rows: watchlist.rows.filter((_, idx) => idx !== rowIndex),
            }))
        },
        [updateActiveWatchlist]
    )

    const handleToggleWatchlistAlerts = useCallback(() => {
        updateActiveWatchlist((watchlist) => ({
            ...watchlist,
            alarmsEnabled: !watchlist.alarmsEnabled,
        }))
    }, [updateActiveWatchlist])

    const handleCopyWatchlist = useCallback(() => {
        if (!activeWatchlist) return
        const duplicate: WatchlistModel = {
            ...activeWatchlist,
            id: makeWatchlistId(activeWatchlist.name),
            name: `${activeWatchlist.name} Kopya`,
            rows: activeWatchlist.rows.map((row) =>
                row.kind === "section" ? { ...row, id: makeWatchlistId(row.title) } : { ...row }
            ),
        }
        setWatchlists((prev) => [duplicate, ...prev])
        setActiveWatchlistId(duplicate.id)
        setShowWatchlistMenu(false)
        showWatchlistToast("Listenin kopyası oluşturuldu.")
    }, [activeWatchlist, showWatchlistToast])

    const handleRenameWatchlist = useCallback(() => {
        if (!activeWatchlist) return
        setWatchlistDialog({
            type: "renameWatchlist",
            watchlistId: activeWatchlist.id,
            value: activeWatchlist.name,
        })
    }, [activeWatchlist])

    const handleDeleteWatchlist = useCallback(() => {
        if (!activeWatchlist) return
        if (watchlists.length <= 1) {
            showWatchlistToast("En az bir liste kalmalı.")
            return
        }
        setWatchlistDialog({
            type: "deleteWatchlist",
            watchlistId: activeWatchlist.id,
            watchlistName: activeWatchlist.name,
        })
    }, [activeWatchlist, watchlists, showWatchlistToast])

    const handleClearWatchlist = useCallback(() => {
        if (!activeWatchlist) return
        setWatchlistDialog({
            type: "clearWatchlist",
            watchlistId: activeWatchlist.id,
            watchlistName: activeWatchlist.name,
        })
    }, [activeWatchlist])

    const handleCreateWatchlist = useCallback(() => {
        setWatchlistDialog({
            type: "createWatchlist",
            value: "",
        })
    }, [])

    const handleLoadWatchlist = useCallback(() => {
        setShowWatchlistSwitcher(true)
        setShowWatchlistMenu(false)
    }, [])

    const handleShareWatchlist = useCallback(async () => {
        if (!activeWatchlist) return
        const symbols = activeWatchlist.rows
            .filter((row): row is WatchlistSymbolRow => row.kind === "symbol")
            .map((row) => row.rawSymbol)
        if (symbols.length === 0) {
            showWatchlistToast("Paylaşmak için listede sembol yok.")
            return
        }
        const payload = `${activeWatchlist.name}: ${symbols.join(", ")}`
        try {
            await navigator.clipboard.writeText(payload)
            showWatchlistToast("Liste panoya kopyalandı.")
        } catch {
            addToast({
                type: "error",
                title: "Pano erisimi yok",
                message: payload,
                duration: 9000,
            })
        }
        setShowWatchlistMenu(false)
    }, [activeWatchlist, addToast, showWatchlistToast])

    const handleWatchlistNotesChange = useCallback(
        (value: string) => {
            updateActiveWatchlist((watchlist) => ({ ...watchlist, notes: value }))
        },
        [updateActiveWatchlist]
    )

    const handleAppendWatchlistNoteTimestamp = useCallback(() => {
        const stamp = new Date().toLocaleString("tr-TR")
        updateActiveWatchlist((watchlist) => {
            const current = watchlist.notes ? `${watchlist.notes}\n` : ""
            return { ...watchlist, notes: `${current}[${stamp}] ` }
        })
        showWatchlistToast("Notlara zaman damgasi eklendi.")
    }, [showWatchlistToast, updateActiveWatchlist])

    const handleCopyWatchlistNotes = useCallback(async () => {
        if (!activeWatchlist) return
        const text = activeWatchlist.notes?.trim()
        if (!text) {
            showWatchlistToast("Kopyalanacak not bulunamadi.")
            return
        }
        try {
            await navigator.clipboard.writeText(text)
            showWatchlistToast("Notlar panoya kopyalandi.")
        } catch {
            addToast({
                type: "error",
                title: "Pano erisimi yok",
                message: text,
                duration: 9000,
            })
        }
    }, [activeWatchlist, addToast, showWatchlistToast])

    const handleClearWatchlistNotes = useCallback(() => {
        if (!activeWatchlist) return
        setWatchlistDialog({
            type: "clearWatchlistNotes",
            watchlistId: activeWatchlist.id,
            watchlistName: activeWatchlist.name,
        })
    }, [activeWatchlist])

    const closeWatchlistDialog = useCallback(() => {
        setWatchlistDialog(null)
    }, [])

    const commitAlarmRuleChange = useCallback((change: AlarmRuleChange) => {
        const result = updateAlarmRuleStorage(change)
        if (!result.ok) {
            showWatchlistToast("Alarm kuralları tarayıcıya kaydedilemedi. İşlem uygulanmadı.")
            return false
        }
        setWatchlistAlarmRules(result.rules)
        return true
    }, [showWatchlistToast])

    const confirmWatchlistDialog = useCallback(() => {
        if (!watchlistDialog) return

        if (watchlistDialog.type === "addSymbol") {
            if (!activeWatchlist) {
                closeWatchlistDialog()
                return
            }

            const parsed = parseSymbolInput(watchlistDialog.value)
            if (!parsed) {
                addToast({
                    type: "error",
                    title: "Gecersiz sembol",
                    message: "Binance veya BIST sembolu deneyin.",
                })
                return
            }

            let added = false
            updateActiveWatchlist((watchlist) => {
                const exists = watchlist.rows.some(
                    (row) =>
                        row.kind === "symbol" &&
                        row.rawSymbol === parsed.rawSymbol &&
                        row.marketType === parsed.marketType
                )
                if (exists) return watchlist
                added = true
                return { ...watchlist, rows: [...watchlist.rows, parsed] }
            })

            showWatchlistToast(
                added
                    ? `${parsed.rawSymbol} listeye eklendi.`
                    : `${parsed.rawSymbol} zaten listede var.`
            )
            closeWatchlistDialog()
            return
        }

        if (watchlistDialog.type === "renameWatchlist") {
            const normalizedName = watchlistDialog.value.trim()
            if (!normalizedName) {
                addToast({
                    type: "error",
                    title: "Liste adi gerekli",
                    message: "Watchlist adini bos birakamazsiniz.",
                })
                return
            }
            if (!commitAlarmRuleChange({
                type: "rename-watchlist",
                watchlistId: watchlistDialog.watchlistId,
                name: normalizedName,
                updatedAt: new Date().toISOString(),
            })) return
            setWatchlists((prev) =>
                prev.map((watchlist) =>
                    watchlist.id === watchlistDialog.watchlistId
                        ? { ...watchlist, name: normalizedName }
                        : watchlist
                )
            )
            setShowWatchlistMenu(false)
            showWatchlistToast("Liste adı güncellendi.")
            closeWatchlistDialog()
            return
        }

        if (watchlistDialog.type === "createWatchlist") {
            const listName = watchlistDialog.value.trim()
            if (!listName) {
                addToast({
                    type: "error",
                    title: "Liste adi gerekli",
                    message: "Yeni watchlist icin bir isim girin.",
                })
                return
            }
            const watchlist: WatchlistModel = {
                id: makeWatchlistId(listName),
                name: listName,
                alarmsEnabled: false,
                notes: "",
                rows: [],
            }
            setWatchlists((prev) => [watchlist, ...prev])
            setActiveWatchlistId(watchlist.id)
            setShowWatchlistMenu(false)
            setShowWatchlistSwitcher(false)
            showWatchlistToast("Yeni liste oluşturuldu.")
            closeWatchlistDialog()
            return
        }

        if (watchlistDialog.type === "deleteWatchlist") {
            const fallback = watchlists.find((watchlist) => watchlist.id !== watchlistDialog.watchlistId)
            if (!commitAlarmRuleChange({ type: "remove-watchlist", watchlistId: watchlistDialog.watchlistId })) return
            setWatchlists((prev) => prev.filter((watchlist) => watchlist.id !== watchlistDialog.watchlistId))
            if (fallback) {
                setActiveWatchlistId(fallback.id)
            }
            setShowWatchlistMenu(false)
            showWatchlistToast("Liste silindi.")
            closeWatchlistDialog()
            return
        }

        if (watchlistDialog.type === "clearWatchlist") {
            setWatchlists((prev) =>
                prev.map((watchlist) =>
                    watchlist.id === watchlistDialog.watchlistId
                        ? { ...watchlist, rows: [] }
                        : watchlist
                )
            )
            setShowWatchlistMenu(false)
            showWatchlistToast("Liste temizlendi.")
            closeWatchlistDialog()
            return
        }

        if (watchlistDialog.type === "clearWatchlistNotes") {
            setWatchlists((prev) =>
                prev.map((watchlist) =>
                    watchlist.id === watchlistDialog.watchlistId
                        ? { ...watchlist, notes: "" }
                        : watchlist
                )
            )
            showWatchlistToast("Notlar temizlendi.")
            closeWatchlistDialog()
        }
    }, [
        activeWatchlist,
        addToast,
        closeWatchlistDialog,
        commitAlarmRuleChange,
        parseSymbolInput,
        showWatchlistToast,
        updateActiveWatchlist,
        watchlistDialog,
        watchlists,
    ])

    const handleToggleAlarmRule = useCallback((ruleId: string) => {
        const displayedRule = watchlistAlarmRules.find((rule) => rule.id === ruleId)
        if (!displayedRule) return
        commitAlarmRuleChange({
            type: "set-enabled", id: ruleId, enabled: !displayedRule.enabled, updatedAt: new Date().toISOString(),
        })
    }, [commitAlarmRuleChange, watchlistAlarmRules])

    const handleRemoveAlarmRule = useCallback((ruleId: string) => {
        commitAlarmRuleChange({ type: "remove", id: ruleId })
    }, [commitAlarmRuleChange])

    const handleHidePaneIndicators = useCallback(() => {
        setActiveIndicators((prev) =>
            prev.map((indicator) =>
                indicator.meta.isOverlay ? indicator : { ...indicator, visible: false }
            )
        )
        showWatchlistToast("Panel indikatorleri gizlendi.")
    }, [showWatchlistToast])

    const handleShowAllIndicators = useCallback(() => {
        setActiveIndicators((prev) => prev.map((indicator) => ({ ...indicator, visible: true })))
        showWatchlistToast("Tum indikatorler gosteriliyor.")
    }, [showWatchlistToast])

    const handleResetIndicatorLayout = useCallback(() => {
        setActiveIndicators(getDefaultActiveIndicators())
        showWatchlistToast("Indikator yerlesimi varsayilana donduruldu.")
    }, [showWatchlistToast])

    const drawer = showRightPanel && (
        <ChartWatchlistDrawer
            symbol={symbol}
            marketType={marketType}
            sessionKey={`${session?.user.username}:${session?.expiresAt}`}
            delayedBistEnabled={bistLegacyEnabled}
            source={watchlistSource}
            catalogs={{ bist: bistSymbols?.symbols ?? EMPTY_SYMBOLS, crypto: binanceSymbols ?? EMPTY_SYMBOLS }}
            onSourceChange={setWatchlistSource}
            onSelect={handleSymbolSelect}
            local={{
                lists: watchlists,
                activeId: activeWatchlistId,
                activeList: activeWatchlist,
                switcherOpen: showWatchlistSwitcher,
                menuOpen: showWatchlistMenu,
                panel: activeUtilityPanel,
                symbolCount: activeWatchlistSymbolRows.length,
                rules: activeWatchlistAlarmRules,
                notice: watchlistNotice,
                cryptoQuotes: cryptoQuoteMap,
                bistQuotes: bistQuoteMap,
            }}
            actions={{
                toggleSwitcher: () => {
                    setShowWatchlistSwitcher(open => !open)
                    setShowWatchlistMenu(false)
                },
                toggleMenu: () => {
                    setShowWatchlistMenu(open => !open)
                    setShowWatchlistSwitcher(false)
                },
                selectList: id => {
                    setActiveWatchlistId(id)
                    setShowWatchlistMenu(false)
                    setShowWatchlistSwitcher(false)
                },
                selectPanel: setActiveUtilityPanel,
                addSymbol: handleAddSymbolToWatchlist,
                removeRow: handleRemoveRowFromWatchlist,
                refreshQuotes: () => {
                    void refetchTickers()
                    void refetchActiveWatchlistBistQuotes()
                },
                shareList: handleShareWatchlist,
                copyList: handleCopyWatchlist,
                renameList: handleRenameWatchlist,
                clearList: handleClearWatchlist,
                deleteList: handleDeleteWatchlist,
                createList: handleCreateWatchlist,
                openListSwitcher: handleLoadWatchlist,
                toggleListAlerts: handleToggleWatchlistAlerts,
                toggleAlarmRule: handleToggleAlarmRule,
                removeAlarmRule: handleRemoveAlarmRule,
                updateNotes: handleWatchlistNotesChange,
                addNoteTimestamp: handleAppendWatchlistNoteTimestamp,
                copyNotes: handleCopyWatchlistNotes,
                clearNotes: handleClearWatchlistNotes,
            }}
            layout={{
                fullscreen: isFullscreen,
                indicatorCount: activeIndicators.length,
                overlayCount: visibleOverlayIndicators.length,
                hideDrawer: () => setShowRightPanel(false),
                toggleFullscreen,
                openDrawing: () => setDrawingPanelOpen(true),
                hidePaneIndicators: handleHidePaneIndicators,
                showAllIndicators: handleShowAllIndicators,
                resetIndicators: handleResetIndicatorLayout,
            }}
        />
    )
    const dialogs = (
        <>
            {editingIndicator && (
                <IndicatorSettingsDialog
                    indicator={editingIndicator}
                    params={draftIndicatorParams}
                    color={draftColor} onColor={setDraftColor}
                    onClose={closeIndicatorSettings}
                    onChange={updateDraftIndicatorParam}
                    onReset={resetDraftIndicatorParams}
                    onApply={applyIndicatorSettings}
                />
            )}

            {isAdmin && alarm?.scope === chartScope && <QuickPriceAlarm symbol={symbol} market={marketType}
                price={alarm.price} timeframe={timeframe} onClose={() => setAlarm(null)} />}
            <ChartWatchlistDialog
                dialog={watchlistDialog}
                onValueChange={(value) =>
                    setWatchlistDialog((prev) => (prev && "value" in prev ? { ...prev, value } : prev))
                }
                onCancel={closeWatchlistDialog}
                onConfirm={confirmWatchlistDialog}
            />
        </>
    )

    return (
        <MultiChartWorkspace workspaceRef={workspaceRef} fullscreen={isFullscreen} drawer={drawer} dialogs={dialogs}>
            <ChartTopToolbar
                chartControls={!reference.external && <>
                    <select aria-label="Grafik türü" className="h-9 rounded border border-border bg-surface px-2 text-xs"
                        value={kind} onChange={event => setStyle({ ...style, kind: event.target.value as ChartStyle["kind"] })}>
                        {Object.entries(chartKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                    <button type="button" className="h-9 rounded border border-border px-2 text-xs aria-pressed:text-primary disabled:opacity-50"
                        aria-pressed={showVolume} disabled={!hasVolume} onClick={() => setStyle({ ...style, volume: !volume })}>
                        {hasVolume ? "Hacim · MA20" : "Hacim yok"}
                    </button>
                </>}
                symbol={symbol}
                marketType={marketType}
                timeframe={timeframe}
                timeZoneLabel={timeFormatters.label}
                dataSource={reference.external ? "Endeks24 · Gecikmeli fiyat" : dataSource}
                referenceChart={reference.external}
                symbolSearch={{
                    open: showSymbolSearch,
                    query: searchQuery,
                    bistSymbols: bistSymbols?.symbols,
                    cryptoSymbols: binanceSymbols,
                    onOpenChange: setShowSymbolSearch,
                    onQueryChange: setSearchQuery,
                    onSelect: handleSymbolSelect,
                }}
                quote={reference.external ? {} : {
                    price: livePrice,
                    change: ticker?.priceChange ?? priceChange,
                    percentage: ticker?.change ?? priceChangePercent,
                    bist: lastBistPrice ? {
                        title: [lastBistPrice.source, lastBistPrice.message].filter(Boolean).join(" · "),
                        time: lastBistPriceTime,
                    } : undefined,
                    crypto: cryptoPrice != null ? {
                        live: cryptoFeed.liveBySymbol[cryptoSymbol] === true,
                        time: cryptoPriceTime,
                        receivedTime: cryptoReceivedTime,
                    } : undefined,
                }}
                activeIndicators={activeIndicators}
                onTimeframeChange={period => {
                    if (reference.external && period === timeframe && hasChartCandles) reference.select(false)
                    setTimeframe(period)
                }}
                indicatorActions={{
                    add: addIndicator,
                    remove: removeIndicator,
                    toggleVisibility: toggleIndicatorVisibility,
                    openSettings: openIndicatorSettings,
                }}
                drawingOpen={drawingPanelOpen}
                watchlistOpen={showRightPanel}
                fullscreen={isFullscreen}
                onToggleDrawing={() => setDrawingPanelOpen(open => !open)}
                onToggleWatchlist={() => setShowRightPanel(open => !open)}
                onToggleFullscreen={toggleFullscreen}
                comparison={isAdmin ? { layout: chartLayout, onLayoutChange: setLayout, syncCursor, onToggleCursor: () => setSyncCursor(value => !value) } : undefined}
            />

            {isBist && isAdmin && <div className="flex min-w-0 flex-wrap items-center gap-3 border-b border-border px-4 py-2">
                {reference.available && <div role="group" aria-label="Grafik kaynağı" className="flex flex-wrap gap-1 rounded border border-border p-1 text-xs">
                    <button type="button" aria-pressed={!reference.external}
                        onClick={() => {
                            if (!historySupported) {
                                setTimeframe("1d")
                                return
                            }
                            reference.select(false)
                            if (reference.external && !hasChartCandles && !isCandlesFetching) void refetchCandles()
                        }}
                        className="min-h-9 rounded-sm px-3 hover:bg-muted aria-pressed:bg-primary/15 aria-pressed:text-primary">
                        {historySupported ? "Rapot mumları" : "Rapot günlük mumları"}
                    </button>
                    <button type="button" aria-pressed={reference.external}
                        onClick={() => { setDrawingPanelOpen(false); reference.select(true) }}
                        className="min-h-9 rounded-sm px-3 hover:bg-muted aria-pressed:bg-primary/15 aria-pressed:text-primary">
                        Endeks24
                    </button>
                </div>}
                <button type="button" aria-pressed={bistLegacyEnabled}
                    onClick={() => setBistLegacyEnabled(value => !value)}
                    className="min-h-9 rounded-sm border border-border bg-surface px-3 text-xs hover:bg-raised">
                    {bistLegacyEnabled ? "Gecikmeli geçmiş etkin" : "Gecikmeli geçmişi aç"}
                </button>
                {bistLegacyEnabled && <span className="text-xs text-muted-foreground">BIST · gecikmeli geçmiş</span>}
                {!reference.external && candlesResponse?.source === "bist_historical_trades" && <span className="text-xs text-amber-300">Yalnız 2015–2021 arşivi · Güncel fiyat yok</span>}
                {!reference.external && delayedClock && <span className="text-xs text-amber-300">Son 15 dk mumunun bitişi {delayedClock} TSİ · En az 15 dk gecikmeli · Son dönem değişebilir</span>}
                {!reference.external && candlesResponse?.source === "bist_intraday_archive" && <span className="text-xs text-muted-foreground">15 dk mumları · Kapanış müzayedesi hariç</span>}
                {!reference.external && candlesResponse?.forming && <span className="text-xs text-amber-300">Son mum henüz kapanmadı · Takipçi RSI son kapanmış mumu kullanır</span>}
                {!reference.external && !!candlesResponse?.incomplete_count && <span className="text-xs text-amber-300">Son sorguda {candlesResponse.incomplete_count} eksik dönem · Yalnız kayıtlı işlemler gösterilir</span>}
                {!reference.external && candlesResponse?.csv_through && <span className="text-xs text-muted-foreground">CSV geçmişi · {candlesResponse.csv_through.split("-").reverse().join(".")} tarihine kadar</span>}
                {!hasChartCandles && !isCandlesFetching && timeframe !== "1d" && <button type="button" onClick={() => setTimeframe("1d")} className="text-xs text-primary underline">Günlük grafiği aç</button>}
                {!hasChartCandles && !isCandlesFetching && <a className="text-xs text-primary underline" href="https://www.yapikredi.com.tr/yatirimci-kosesi/borsa/hisse-senedi-fiyatlari" target="_blank" rel="noopener noreferrer">15 dk gecikmeli BIST ekranı</a>}
            </div>}

            {ticker && <div className="flex flex-wrap items-center gap-x-4 border-b border-border px-4 py-1 font-mono text-xs tabular-nums">
                <span className="text-muted-foreground">24 saat · {cryptoFeed.liveBySymbol[cryptoSymbol] ? "Binance" : "Son kayıt"}</span>
                <span>Fiyat zamanı {marketTime(cryptoFeed.sourceTimeBySymbol[cryptoSymbol]) ?? "bilinmiyor"}</span>
                <span>Değişim %{ticker.change?.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) ?? "—"}</span>
                <span>Yüksek {ticker.high24h?.toLocaleString("tr-TR", { maximumFractionDigits: 8 }) ?? "—"}</span>
                <span>Düşük {ticker.low24h?.toLocaleString("tr-TR", { maximumFractionDigits: 8 }) ?? "—"}</span>
                <span>Hacim {ticker.volume24h?.toLocaleString("tr-TR", { maximumFractionDigits: 4 }) ?? "—"} {symbol.replace(/USDT$/, "")}</span>
            </div>}
            {!reference.external && kind === "heikin" && <p className="px-4 py-1 text-xs text-amber-300">Heikin Ashi mumları hesaplanmış değerlerdir. Göstergeler ve alarmlar gerçek fiyatları kullanır.</p>}
            {!hasVolume && visibleOverlayIndicators.some(ind => ind.meta.id === "vwap") && <p className="px-4 py-1 text-xs text-amber-300">VWAP için hacim verisi gerekli.</p>}
            {/* OHLCV Info Bar */}
            {!reference.external && displayOHLCV && (
                <div className="flex shrink-0 items-center gap-6 overflow-x-auto px-4 py-2 border-b border-border/30 bg-muted/10">
                    <div className="flex items-center gap-6 text-sm">
                        <div className="flex items-center gap-2">
                            <span className="text-muted-foreground text-xs uppercase">Açılış</span>
                            <span className="font-medium mono-numbers">{displayOHLCV.open.toFixed(2)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-muted-foreground text-xs uppercase">Yüksek</span>
                            <span className="font-medium mono-numbers text-profit">{displayOHLCV.high.toFixed(2)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-muted-foreground text-xs uppercase">Düşük</span>
                            <span className="font-medium mono-numbers text-loss">{displayOHLCV.low.toFixed(2)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-muted-foreground text-xs uppercase">Kapanış</span>
                            <span className={cn("font-medium mono-numbers", displayOHLCV.close >= displayOHLCV.open ? "text-profit" : "text-loss")}>{displayOHLCV.close.toFixed(2)}</span>
                        </div>
                        {displayOHLCV.open > 0 && <span className="whitespace-nowrap text-xs">Değişim {(((displayOHLCV.close / displayOHLCV.open) - 1) * 100).toFixed(2)}%</span>}
                        <span className="whitespace-nowrap text-xs">Aralık {(displayOHLCV.high - displayOHLCV.low).toFixed(2)}</span>
                        <div className="flex items-center gap-2">
                            <span className="text-muted-foreground text-xs uppercase">Hacim</span>
                            <span className="font-medium mono-numbers">{finiteNumber(displayOHLCV.volume)
                                ? displayOHLCV.volume.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "—"}</span>
                        </div>
                    </div>
                    <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        <span>{currentCrosshair ? timeFormatters.timeFormatter(currentCrosshair.time) : 'Son Mum'}</span>
                    </div>
                </div>
            )}

            <ChartComparisonGrid layout={chartLayout} primary={{ symbol, market: marketType }} heightClass={comparisonSize} cursor={cursor}
                bistLegacyEnabled={bistLegacyEnabled}
                catalogs={{ bist: bistSymbols?.symbols ?? EMPTY_SYMBOLS, crypto: binanceSymbols ?? EMPTY_SYMBOLS }}
                session={isAdmin && session ? { username: session.user.username, expiresAt: session.expiresAt } : null}
                onPromote={(instrument, period) => { handleSymbolSelect(instrument.symbol, instrument.market); setTimeframe(period) }}>
                {reference.external && <BistReferenceChart symbol={symbol} hasCandles={hasChartCandles} />}
                {/* Keep the chart instance and indicator panes mounted at their real width. */}
                <div inert={reference.external} className={reference.external ? "invisible h-0 overflow-hidden" : undefined}>
                    <ChartCanvasStage
                        containerRef={chartContainerRef}
                        overlays={visibleOverlayIndicators}
                        hasIndicatorPanes={visiblePanelIndicators.length > 0}
                        fullscreen={isFullscreen}
                        heightClass={comparisonSize}
                        hasCandles={hasChartCandles}
                        loading={isCandlesLoading}
                        fetching={isCandlesFetching}
                        error={isCandlesError ? candlesErrorMessage : null}
                        closesAt={liveCandle ? isDerived(timeframe) ? chartBarEnd(lastOpen, timeframe) : kline.closesAt : null}
                        onRetry={() => void refetchCandles()}
                        onToggleIndicator={toggleIndicatorVisibility}
                        onOpenIndicator={openIndicatorSettings}
                        onRemoveIndicator={removeIndicator}
                        controls={hasChartCandles && <>
                            <div role="group" aria-label="Fiyat ölçeği" className="absolute bottom-1 right-1 z-[23] flex rounded border border-border bg-card/95 text-xs">
                                {([1, 2, 0] as const).map(value => <button key={value} aria-pressed={value === mode}
                                    className="min-h-7 min-w-8 px-1 hover:bg-raised aria-pressed:text-primary"
                                    onClick={() => {
                                        setStyle({ ...style, mode: mode === value ? 0 : value })
                                        chartInstance.current?.priceScale("right").applyOptions({ autoScale: true })
                                    }}>{["Oto", "Log", "%"][value]}</button>)}
                            </div>
                            {isAdmin && activeTool === "none" && <button ref={axisButton}
                                className="absolute right-[66px] top-1/2 z-[23] grid size-7 place-items-center rounded-full border border-primary/60 bg-card text-lg text-primary hover:bg-raised"
                                aria-label="Bu fiyata alarm kur" title="+ Bu fiyata alarm kur"
                                onClick={() => {
                                    const price = axisPrice.current ?? livePrice
                                    if (price && price > 0) setAlarm({ scope: chartScope, price: Number(price.toFixed(isBist ? 2 : 8)) })
                                }}>+</button>}
                        </>}
                        drawingTools={isAdmin && (
                            <ChartDrawingTools
                                key={`${marketType}:${symbol}:${timeframe}:${session?.user.username ?? "anonymous"}`}
                                chartRef={chartInstance}
                                seriesRef={seriesInstance}
                                containerRef={chartContainerRef}
                                ready={!!chartReady}
                                username={session!.user.username}
                                market={marketType}
                                symbol={symbol}
                                timeframe={timeframe}
                                step={getTimeframeStepSeconds(timeframe)}
                                candles={candles}
                                parseTime={parseChartTimeToUnix}
                                projectionVersion={overlayRenderNonce}
                                open={drawingPanelOpen}
                                onOpenChange={setDrawingPanelOpen}
                                onDrawingMode={onDrawingMode}
                                onCountChange={onDrawingCountChange}
                            />
                        )}
                    />

                    {/* Indicator Panels */}
                    {hasFullHistory && visiblePanelIndicators.map((ind, index) => (
                        <IndicatorPane
                            key={ind.id}
                            indicator={ind}
                            candles={calculationCandles}
                            precomputedSeries={workerComputationState.panes[ind.id] || null}
                            dataScope={chartScope}
                            onRemove={() => removeIndicator(ind.id)}
                            onSettings={() => openIndicatorSettings(ind.id)}
                            onHide={() => toggleIndicatorVisibility(ind.id)}
                            onCursor={onPaneCursor}
                            mainChartRef={chartInstance}
                            hoveredUnixTime={hoveredUnixTime}
                            timeZone={timeFormatters.timeZone}
                            showTimeScale={index === visiblePanelIndicators.length - 1}
                            onChartReady={registerIndicatorChart}
                        />
                    ))}

                    <CustomIndicatorPanel symbol={symbol} market={marketType} timeframe={timeframe} />

                    {/* Status Bar */}
                    <MarketDataStatus compact metadata={{ ...metadata, message: dataSource }} />
                    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-border/30 text-xs text-muted-foreground">
                        <div className="flex flex-wrap items-center gap-4">
                            <span className="flex items-center gap-1.5">{candleStatus}</span>
                            <span>{candles.length} mum</span>
                            {candles.length > 0 && <span>Hesap başlangıcı {candles[0].time}</span>}
                            <span>Periyot: {currentTimeframeLabel}</span>
                            {activeIndicators.length > 0 && <span className="flex items-center gap-1"><LineChart className="h-3 w-3 text-primary" />{activeIndicators.length} indikatör</span>}
                        </div>
                        <div className="flex items-center gap-4">
                            {hasFullHistory && (backfillStatus === "end" || backfillStatus === "limit"
                                ? <span>{backfillStatus === "end" ? "Daha eski mum yok" : "Bu görünümün geçmiş sınırına ulaşıldı"}</span>
                                : backfillStatus === "changed" ? <button type="button" className="text-warning underline"
                                    disabled={isCandlesFetching} onClick={() => void refetchCandles()}>Kaynak veya sürüm değişti · Geçmişi yenile</button>
                                : <button type="button" disabled={backfillStatus === "loading"} onClick={() => void loadOlder(true)}
                                    className="rounded border border-border/50 px-2 py-1.5 hover:bg-muted disabled:opacity-50">
                                    {backfillStatus === "loading" ? "Eski mumlar yükleniyor…" : backfillStatus === "error"
                                        ? "Eski mumlar yüklenemedi · tekrar dene" : "Eski mumları yükle"}
                                </button>)}
                            <span>Kaynak: {dataSource}</span>
                        </div>
                    </div>
                </div>
            </ChartComparisonGrid>
        </MultiChartWorkspace>
    )
}

export default AdvancedChartPage
