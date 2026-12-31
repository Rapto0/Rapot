"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { FlashPrice, SymbolSummary } from "./symbol-summary"
import { readTerminalPreferences } from "@/lib/terminal-preferences"
import { useQuery } from "@tanstack/react-query"
import { fetchServerWatchlists } from "@/lib/api/advanced-alarms-api"
import { fetchBistSymbols, fetchCryptoSymbols, fetchRsiSnapshot } from "@/lib/api/ops-api"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import { useMarketSnapshot } from "@/lib/hooks/use-market-snapshot"
import { useBinanceTickerFeed } from "@/lib/hooks/use-binance-ticker"
import {
    ALL_RSI_COLUMNS, RSI_PRESETS, RSI_TIMEFRAMES, TRACKER_PAGE_SIZE, TRACKER_PAGE_SIZES, TRACKER_REFRESH_MS, RSI_COLUMNS_STORAGE_KEY,
    buildTrackerCsv, parseTrackerUrlState, serializeTrackerUrlState, storedRsiColumns, summarizeRsiCells,
    TRACKER_CRYPTO_PAIR, trackerAlarmHref, trackerChartHref, trackerNumber, trackerOpeningMilestones, trackerPage, trackerPollInterval, trackerQuoteFresh,
    rsiDisplayStatus, rsiDisplayValue, rsiSourceTime, toggleRsiColumn,
    type RsiPreset, type RsiSnapshot, type RsiTimeframe, type TrackerMarket, type RsiFilter, type RsiSort, type TrackerPageSize, type TrackerSelection,
} from "@/lib/rsi-tracker"
import { Badge } from "@/components/ui/badge"
import { KpiRibbon } from "@/components/ui/kpi-ribbon"
import { cn } from "@/lib/utils"

const control = "inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-base px-3 text-xs font-medium transition-colors hover:border-border-strong hover:bg-raised disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
const refreshPolicy = { refetchInterval: TRACKER_REFRESH_MS, staleTime: TRACKER_REFRESH_MS, retry: false }
const clock = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", timeStyle: "medium" })
const timingMilestones = ["first-response", "first-rows", "first-price", "first-numeric-rsi", "first-live-rsi", "first-usable-table"] as const
const viewStorageKey = "rapot.rsi.view"
let browserViewId = ""
let browserViewClaim: Promise<string> | undefined

function claimTrackerView(locks: LockManager, candidate: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
        void locks.request(`rapot-rsi:${candidate}`, { ifAvailable: true }, lock => {
            if (!lock) {
                resolve(claimTrackerView(locks, window.crypto.randomUUID()))
                return
            }
            try { window.sessionStorage.setItem(viewStorageKey, candidate) } catch { /* A document still has its own view. */ }
            resolve(candidate)
            // Keep the claim for this document, including a history-cache restore.
            return new Promise<void>(release => {
                function unload(event: PageTransitionEvent) {
                    if (event.persisted) return
                    window.removeEventListener("pagehide", unload)
                    release()
                }
                window.addEventListener("pagehide", unload)
            })
        }).catch(reject)
    })
}

function useTrackerViewId() {
    const [view, setView] = useState("")
    useEffect(() => {
        const locks = window.navigator?.locks
        browserViewId ||= window.crypto.randomUUID()
        if (!locks) {
            setView(browserViewId)
            return
        }
        if (!browserViewClaim) {
            let saved: string | null = null
            try { saved = window.sessionStorage.getItem(viewStorageKey) } catch { /* Storage may be disabled. */ }
            const candidate = saved && /^[a-z0-9-]{16,48}$/.test(saved) ? saved : browserViewId
            browserViewClaim = claimTrackerView(locks, candidate).catch(() => browserViewId)
        }
        let active = true
        void browserViewClaim.then(id => { if (active) setView(id) })
        return () => { active = false }
    }, [])
    return view
}

function useTrackerTiming(scope: string, response: boolean, hasRows: boolean,
    { price, numeric, live, usable }: ReturnType<typeof trackerOpeningMilestones>,
    { total, numeric: cells, ready, retained }: ReturnType<typeof summarizeRsiCells>) {
    useEffect(() => {
        const timeline = window.performance
        if (!timeline) return
        for (const milestone of timingMilestones) {
            timeline.clearMarks(`rapot.rsi.${milestone}`)
            timeline.clearMeasures(`rapot.rsi.${milestone}`)
        }
        timeline.clearMarks("rapot.rsi.scope")
        timeline.clearMarks("rapot.rsi.coverage")
        timeline.mark("rapot.rsi.scope")
    }, [scope])
    useEffect(() => {
        const timeline = window.performance
        if (!timeline || !total) return
        const record = () => {
            const reached = [response, hasRows, price, numeric, live, usable]
            for (const [index, milestone] of timingMilestones.entries()) {
                const name = `rapot.rsi.${milestone}`
                if (reached[index] && !timeline.getEntriesByName(name, "mark").length) {
                    timeline.mark(name)
                    timeline.measure(name, "rapot.rsi.scope", name)
                }
            }
            timeline.clearMarks("rapot.rsi.coverage")
            timeline.mark("rapot.rsi.coverage", { detail: { numeric: cells, total, ready, retained } })
        }
        const frame = window.requestAnimationFrame(record)
        return () => window.cancelAnimationFrame(frame)
    }, [scope, response, hasRows, price, numeric, live, usable, total, cells, ready, retained])
}

function useRsiClock(snapshot: RsiSnapshot | undefined, updatedAt: number) {
    const [clock, setClock] = useState({ updatedAt: 0, time: 0 })
    useEffect(() => {
        if (!snapshot?.observed_at || !updatedAt) return
        const observedAt = snapshot.observed_at + (snapshot.snapshot_age ?? 0)
        const deadlines = Object.values(snapshot.rows).flatMap(row => row.source_time != null
            ? [row.source_time + 30.001] : [])
        if (!deadlines.length) return
        let timer: number
        const advance = () => {
            const now = observedAt + Math.max(0, Date.now() - updatedAt) / 1000
            setClock({ updatedAt, time: now })
            const next = Math.min(...deadlines.filter(at => at > now))
            if (Number.isFinite(next)) timer = window.setTimeout(advance, Math.ceil((next - now) * 1000))
        }
        const first = Math.min(...deadlines)
        timer = window.setTimeout(advance, Math.max(0, Math.ceil((first - observedAt) * 1000) - (Date.now() - updatedAt)))
        return () => window.clearTimeout(timer)
    }, [snapshot, updatedAt])
    return clock.updatedAt === updatedAt && updatedAt > 0 ? clock.time : (snapshot?.observed_at ?? 0) + (snapshot?.snapshot_age ?? 0)
}

function createPollingSchedule() {
    let scope = ""
    let startedAt = 0
    return {
        start(nextScope: string) {
            if (scope === nextScope) return
            scope = nextScope
            startedAt = Date.now()
        },
        interval: (data?: RsiSnapshot) => trackerPollInterval(data, startedAt, Date.now()),
        expired: (updatedAt: number) => updatedAt + TRACKER_REFRESH_MS <= Date.now(),
    }
}

export function RsiTracker() {
    const { allowed, sessionKey } = usePrivateMarket()
    const [detail, showDetail] = useState("")
    const [selected, setSelected] = useState("")
    const setDetail = (symbol: string) => { showDetail(symbol); if (symbol) setSelected(symbol) }
    const [market, setMarket] = useState<TrackerMarket>("BIST")
    const [search, setSearch] = useState("")
    const [descending, setDescending] = useState(false)
    const [{page, snapshotId}, setCursor] = useState<{page: number; snapshotId?: string}>({ page: 0 })
    const setPage = (page: number, snapshotId?: string) => setCursor({ page, snapshotId })
    const [size, setSize] = useState<TrackerPageSize>(TRACKER_PAGE_SIZE)
    const [columns, setColumns] = useState<RsiTimeframe[]>(() => [...ALL_RSI_COLUMNS])
    const [showColumns, setShowColumns] = useState(false)
    const [expiredRsiAt, setExpiredRsiAt] = useState(0)
    const [listId, setListId] = useState("")
    const [filters, setFilters] = useState<RsiFilter[]>([])
    const [sort, setSort] = useState<RsiSort | null>(null)
    const [delayedBistPrices, setDelayedBistPrices] = useState(false)
    const [preferencesLoaded, setPreferencesLoaded] = useState(false)
    const view = useTrackerViewId()
    const [schedule] = useState(createPollingSchedule)
    const [mode, setMode] = useState<"closed" | "developing">("closed")
    const symbolQuery = search.trim().toUpperCase()
    const symbols = useQuery({
        queryKey: ["rsi-tracker-symbols", sessionKey, market],
        queryFn: ({ signal }) => market === "BIST" ? fetchBistSymbols(signal) : fetchCryptoSymbols(signal),
        enabled: allowed && preferencesLoaded, staleTime: 300_000, retry: false,
    })
    const watchlists = useQuery({
        queryKey: ["rsi-tracker-watchlists", sessionKey], queryFn: ({ signal }) => fetchServerWatchlists(signal),
        enabled: allowed, ...refreshPolicy,
    })
    const selectedList = watchlists.data?.watchlists.find(list => list.id === listId)
    const universe = useMemo(() => {
        if (!allowed || !preferencesLoaded) return []
        const supported = market === "Kripto" ? TRACKER_CRYPTO_PAIR : /^[A-Z0-9]{1,20}$/
        const available = [...new Set((symbols.data?.symbols ?? []).filter(symbol => supported.test(symbol)))]
        if (!listId) return available
        const members = new Set(selectedList?.symbols.filter(item => item.market_type === market).map(item => item.symbol))
        return available.filter(symbol => members.has(symbol))
    }, [allowed, preferencesLoaded, symbols.data, listId, selectedList, market])
    const fallback = useMemo(() => trackerPage(universe, symbolQuery, descending, page, size),
        [universe, symbolQuery, descending, page, size])
    const selection = useMemo<TrackerSelection>(() => ({
        page, size, search: symbolQuery.slice(0, 32), descending, sort,
        filters: filters.filter(item => item.min.trim() || item.max.trim()).map(item => ({
            period: item.period, minimum: Number(item.min || 0), maximum: Number(item.max || 100),
        })),
    }), [page, size, symbolQuery, descending, sort, filters])
    const invalidBounds = selection.filters.some(({ minimum, maximum }) =>
        !Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum < 0 || maximum > 100 || minimum > maximum)

    const rsiScope = JSON.stringify([market, listId, selection, columns, mode])
    const rsi = useQuery({
        queryKey: ["rsi-tracker-values", sessionKey, view, market, universe, columns, mode, snapshotId, selection],
        queryFn: async ({ signal }) => {
            schedule.start(rsiScope)
            try {
                return await fetchRsiSnapshot(view, market, universe, columns, signal, selection, mode, ...(snapshotId ? [snapshotId] : []))
            } catch (error) {
                if (snapshotId && !signal.aborted && (error as {status?: number})?.status === 409) {
                    setCursor(current => current.snapshotId === snapshotId ? { page: 0 } : current)
                }
                throw error
            }
        },
        enabled: allowed && Boolean(view) && preferencesLoaded && !!symbols.data && (!listId || !!watchlists.data) && !invalidBounds,
        refetchInterval: query => snapshotId ? false : query.state.data?.source === null ? TRACKER_REFRESH_MS
            : query.state.status === "error" ? TRACKER_REFRESH_MS
            : schedule.interval(query.state.data),
        refetchIntervalInBackground: false, retry: false, staleTime: 0, gcTime: snapshotId ? 0 : TRACKER_REFRESH_MS,
        // The view has one server lease. Returning to a cached page must register it again.
        refetchOnWindowFocus: query => schedule.expired(query.state.dataUpdatedAt),
        refetchOnReconnect: true,
    })
    useEffect(() => {
        if (!snapshotId || !allowed) return
        const timer = window.setTimeout(() => setCursor({ page: 0 }), TRACKER_REFRESH_MS)
        return () => window.clearTimeout(timer)
    }, [snapshotId, page, allowed])
    const { isFetching: fetchingRsi, refetch: refetchRsi } = rsi
    useEffect(() => {
        if (market !== "BIST" || !allowed || !preferencesLoaded) return
        const changed = () => {
            if (document.hidden) return
            if (snapshotId || page) setCursor({ page: 0 })
            else if (!fetchingRsi) void refetchRsi()
        }
        window.addEventListener("rapot:bist-version", changed)
        return () => window.removeEventListener("rapot:bist-version", changed)
    }, [market, allowed, preferencesLoaded, snapshotId, page, fetchingRsi, refetchRsi])
    const archive = market === "BIST" && rsi.data?.archive_date
    const shownColumns = RSI_TIMEFRAMES.filter(item => columns.includes(item.id))
    // Put supported periods first without changing stored column preferences.
    if (archive) shownColumns.sort((a, b) => Number(/[mh]$/.test(a.id)) - Number(/[mh]$/.test(b.id)))
    const columnGroups = [...new Set(shownColumns.map(item => item.group))]
    const serverPage = rsi.data?.selection
    const hasFilters = selection.filters.length > 0
    const visible = useMemo(() => serverPage ? { ...serverPage, rows: serverPage.symbols }
        : hasFilters ? { ...fallback, rows: [] } : fallback, [serverPage, hasFilters, fallback])
    const tracked = visible.rows
    const bistSymbols = useMemo(() => allowed && market === "BIST" ? visible.rows.slice(0, TRACKER_PAGE_SIZE).map(symbol => `${symbol}.IS`) : [], [allowed, market, visible.rows])
    const cryptoSymbols = useMemo(() => allowed && market === "Kripto" ? visible.rows.filter(symbol => /^[A-Z0-9]+$/.test(symbol)) : [], [allowed, market, visible.rows])
    const quotes = useMarketSnapshot(bistSymbols, TRACKER_REFRESH_MS, { source: "legacy", enabled: delayedBistPrices && !archive })
    const crypto = useBinanceTickerFeed(cryptoSymbols, {
        paused: !allowed || market !== "Kripto", flushIntervalMs: 1000, firstFlushMs: 800,
    })
    const [quoteClock, setQuoteClock] = useState(0)
    useEffect(() => {
        if (!allowed || market !== "Kripto") return
        const timer = window.setInterval(() => setQuoteClock(Date.now()), 1000)
        return () => window.clearInterval(timer)
    }, [market, allowed])

    useEffect(() => {
        let initialColumns = [...ALL_RSI_COLUMNS]
        try { initialColumns = storedRsiColumns(window.localStorage.getItem(RSI_COLUMNS_STORAGE_KEY)) } catch { /* Storage may be disabled. */ }
        let urlState: Partial<ReturnType<typeof parseTrackerUrlState>> = {}
        try {
            if (typeof window.location?.search === "string" && window.location.search) {
                urlState = parseTrackerUrlState(window.location.search)
            }
        } catch { /* Ignore unavailable location search in non-browser harnesses. */ }
        setMarket(urlState.market ?? readTerminalPreferences().market)
        if (urlState.mode !== undefined) setMode(urlState.mode)
        if (urlState.search !== undefined) setSearch(urlState.search)
        if (urlState.descending) setDescending(true)
        // Snapshot IDs stay out of the URL. A new tab always starts with a fresh first page.
        if (urlState.size !== undefined) setSize(urlState.size)
        if (urlState.listId !== undefined) setListId(urlState.listId)
        if (urlState.filters?.length) {
            const needed = new Set<RsiTimeframe>(initialColumns)
            for (const filter of urlState.filters) needed.add(filter.period)
            initialColumns = RSI_TIMEFRAMES.filter(item => needed.has(item.id)).map(item => item.id)
            setFilters(urlState.filters)
        }
        if (urlState.sort) {
            const needed = new Set<RsiTimeframe>(initialColumns)
            needed.add(urlState.sort.period)
            initialColumns = RSI_TIMEFRAMES.filter(item => needed.has(item.id)).map(item => item.id)
            setSort(urlState.sort)
        }
        setColumns(initialColumns)
        setPreferencesLoaded(true)
    }, [])
    useEffect(() => {
        if (!preferencesLoaded) return
        try {
            if (typeof window.history?.replaceState === "function" && typeof window.location?.pathname === "string") {
                const query = serializeTrackerUrlState({ market, mode, search, descending, page, size, listId, filters, sort })
                const nextUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname
                const currentUrl = `${window.location.pathname}${window.location.search ?? ""}`
                if (nextUrl !== currentUrl) window.history.replaceState(null, "", nextUrl)
            }
        } catch { /* History synchronization is best-effort. */ }
    }, [preferencesLoaded, market, mode, search, descending, page, size, listId, filters, sort])
    useEffect(() => {
        const updatedAt = rsi.dataUpdatedAt
        if (!updatedAt) return
        const deadline = updatedAt + TRACKER_REFRESH_MS + 15_000 - (rsi.data?.snapshot_age ?? 0) * 1000
        const timer = window.setTimeout(() => setExpiredRsiAt(updatedAt), Math.max(0, deadline - Date.now()))
        return () => window.clearTimeout(timer)
    }, [rsi.dataUpdatedAt, rsi.data?.snapshot_age])
    useEffect(() => {
        if (preferencesLoaded) {
            try { window.localStorage.setItem(RSI_COLUMNS_STORAGE_KEY, JSON.stringify(columns)) } catch { /* The current view still works. */ }
        }
    }, [columns, preferencesLoaded])

    const liveRsiUnavailable = rsi.data?.source === null
    const restoringRsi = rsi.data !== undefined && !rsi.isFetchedAfterMount
    const rsiStale = restoringRsi || rsi.isError || rsi.isPaused || (expiredRsiAt > 0 && expiredRsiAt === rsi.dataUpdatedAt)
    const rsiTimedOut = rsi.error && "status" in rsi.error && rsi.error.status === 408
    const observedAt = useRsiClock(rsi.data, rsi.dataUpdatedAt)
    const resultRows = tracked
    const readiness = useMemo(() => summarizeRsiCells(tracked, rsi.data, columns, !rsiStale, observedAt), [tracked, rsi.data, columns, rsiStale, observedAt])
    const extremeCounts = useMemo(() => {
        let latestSession = 0
        let olderSession = 0
        let oversold = 0
        let overbought = 0
        for (const sym of resultRows) {
            const row = rsi.data?.rows[sym]
            if (!row) continue
            const rowStale = rsiStale || !trackerQuoteFresh(row.source_time, observedAt)
            for (const col of shownColumns) {
                const cell = row.cells[col.id]
                const val = cell?.status === "ready" && !rowStale && cell.value != null ? cell.value : rsiDisplayValue(cell)
                if (val == null || !Number.isFinite(val)) continue
                if (cell?.last?.current === false || cell?.status === "stale" || (rowStale && (cell?.status === "ready" || cell?.last?.source === "binance_spot" && cell.last.kind === "candle"))) {
                    olderSession++
                    continue
                }
                if (cell?.last?.current === true) latestSession++
                if (val <= 30) oversold++
                else if (val >= 70) overbought++
            }
        }
        return { oversold, overbought, latestSession, olderSession }
    }, [resultRows, rsi.data, rsiStale, observedAt, shownColumns])
    const sessionEnded = market === "BIST" && tracked.length > 0 && tracked.every(symbol => rsi.data?.rows[symbol]?.session_ended)
    const frozen = !!rsi.data?.snapshot_id
    // Display, CSV and first-usable timing must share the same observation.
    const pricesBySymbol = useMemo(() => Object.fromEntries(resultRows.map(symbol => {
        const row = rsi.data?.rows[symbol]
        const quote = archive ? undefined : quotes.data?.[`${symbol}.IS`]
        const tick = crypto.prices[symbol]
        const marketPrice = frozen ? row?.price : market === "BIST" ? quote?.value : tick?.price
        const change = row?.adjustment_unverified ? null
            : frozen || marketPrice == null ? row?.change_pct : market === "BIST" ? quote?.change : tick?.change
        return [symbol, { marketPrice, price: marketPrice ?? row?.last_price?.value, change }]
    })), [resultRows, rsi.data, archive, market, frozen, quotes.data, crypto.prices])
    const opening = useMemo(() => trackerOpeningMilestones(resultRows, rsi.data, columns, !rsiStale, observedAt,
        symbol => pricesBySymbol[symbol].price),
    [resultRows, rsi.data, columns, rsiStale, observedAt, pricesBySymbol])
    useTrackerTiming(JSON.stringify([sessionKey, rsiScope]),
        rsi.isFetchedAfterMount && rsi.isSuccess, resultRows.length > 0, opening, readiness)
    const filtering = hasFilters
    const skippedMembers = selectedList?.symbols.filter(item => item.market_type === market && !universe.includes(item.symbol)).length ?? 0
    const fetching = symbols.isFetching || watchlists.isFetching || rsi.isFetching || (market === "BIST" && quotes.isFetching)
    const lastUpdated = rsi.dataUpdatedAt > 0 && tracked.length > 0 ? clock.format(rsi.dataUpdatedAt) : null

    if (!allowed) return <p className="p-4 text-sm">Takipçi için yönetici girişi gerekir.</p>

    const switchMarket = (value: TrackerMarket) => {
        if (value === market) return
        setSelected("")
        setMarket(value); setSearch(""); setPage(0)
    }
    const resetView = () => { setSearch(""); setDescending(false); setPage(0); setColumns([...ALL_RSI_COLUMNS]); setFilters([]); setSort(null) }
    const chooseColumns = (next: RsiTimeframe[]) => {
        setPage(0)
        setColumns(next)
        setFilters(previous => previous.filter(filter => next.includes(filter.period)))
        setSort(previous => previous && next.includes(previous.period) ? previous : null)
    }
    const updateFilter = (index: number, change: Partial<RsiFilter>) => {
        setFilters(previous => previous.map((filter, position) => position === index ? { ...filter, ...change } : filter))
        setPage(0)
    }
    const applyPreset = (preset: RsiPreset) => {
        const needed = new Set<RsiTimeframe>(columns)
        for (const filter of preset.filters) needed.add(filter.period)
        needed.add(preset.sort.period)
        const nextColumns = RSI_TIMEFRAMES.filter(item => needed.has(item.id)).map(item => item.id)
        if (nextColumns.length !== columns.length) setColumns(nextColumns)
        setFilters(preset.filters.map(item => ({ ...item })))
        setSort({ ...preset.sort })
        setPage(0)
    }
    const exportCsv = () => {
        const csv = buildTrackerCsv(resultRows, market, pricesBySymbol, rsi.data, columns, rsiStale, observedAt)
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement("a")
        anchor.href = url
        anchor.download = `rapot-rsi-${market.toLowerCase()}-s${visible.page + 1}.csv`
        anchor.click()
        URL.revokeObjectURL(url)
    }
    const sourceLabel = market === "BIST" ? "Borsa İstanbul · TRY" : "Binance Spot · USDT"
    const refresh = () => {
        void symbols.refetch()
        void watchlists.refetch()
        if (snapshotId || page) setPage(0)
        else if (view && preferencesLoaded && symbols.data && (!listId || watchlists.data) && !invalidBounds) void rsi.refetch()
        if (market === "BIST" && !archive && delayedBistPrices && bistSymbols.length) void quotes.refetch()
        if (market === "Kripto") crypto.flush()
    }

    return <div className="min-w-0 space-y-3">
        {detail && allowed && <SymbolSummary symbol={detail} market={market} mode={mode} onDismiss={() => setDetail("")}/>}
        <KpiRibbon
            items={[
                {
                    label: "Aktif Kapsam",
                    value: `${resultRows.length} / ${visible.matched}`,
                    tone: "brand",
                    hint: `Sayfa ${visible.page + 1}/${visible.pages} · ${sourceLabel}`,
                },
                {
                    label: "Sayısal Hücre",
                    value: `${readiness.numeric} / ${readiness.total}`,
                    tone: readiness.ready > 0 || extremeCounts.latestSession > 0 ? "profit" : "neutral",
                    hint: archive
                        ? `${extremeCounts.latestSession} son seans · ${extremeCounts.olderSession} eski · ${readiness.insufficient} yetersiz geçmiş`
                        : `${readiness.ready} güncel · ${readiness.retained} son kayıt · ${readiness.insufficient} yetersiz geçmiş`,
                },
                {
                    label: "Aşırı Satım (≤ 30)",
                    value: String(extremeCounts.oversold),
                    tone: extremeCounts.oversold > 0 ? "profit" : "neutral",
                    hint: `${shownColumns.length} seçili periyotta ≤ 30 gözlemi`,
                },
                {
                    label: "Aşırı Alım (≥ 70)",
                    value: String(extremeCounts.overbought),
                    tone: extremeCounts.overbought > 0 ? "warning" : "neutral",
                    hint: `${shownColumns.length} seçili periyotta ≥ 70 gözlemi`,
                },
            ]}
        />

        <section aria-label="RSI takipçisi" className="terminal-panel min-w-0 overflow-hidden rounded-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-raised/45 px-4 py-3">
            <div className="flex items-center gap-2.5">
                <div className="flex rounded-sm border border-border bg-base p-1" role="group" aria-label="Takip edilecek piyasa">
                    {(["BIST", "Kripto"] as const).map(value => <button key={value} type="button" aria-pressed={market === value} onClick={() => switchMarket(value)} className={cn("min-h-9 rounded-sm px-4 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand", market === value ? (value === "BIST" ? "bg-amber-500/20 text-amber-200 border border-amber-500/40" : "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40") : "text-muted-foreground hover:bg-raised hover:text-foreground")}>{value === "BIST" ? "Hisseler" : "Kripto"}</button>)}
                </div>
                <Badge variant={market === "BIST" ? "bist" : "crypto"}>{sourceLabel}</Badge>
                {market === "BIST" && !archive && delayedBistPrices && (
                    <Badge variant="warning">Gecikmeli günlük veri</Badge>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <label>RSI (14) <select aria-label="RSI hesap türü" className={control} value={mode} onChange={event => { setMode(event.target.value === "closed" ? "closed" : "developing"); setPage(0) }}>
                    <option value="closed">Son kapanmış mum</option>
                    <option value="developing">Gelişen mum</option>
                </select></label>
                {sessionEnded && <span className="text-amber-300">BIST seansı kapalı</span>}
                <span>{readiness.waiting > 0 ? "RSI hazırlanıyor" : `RSI yenilemesi · ${TRACKER_REFRESH_MS / 1000} sn`}</span>
                {tracked.length > 0 && <span className="tabular-nums" title="Son RSI yanıtının ekran alım saati">{lastUpdated ? `Son yenileme ${lastUpdated} TSİ` : "İlk RSI verisi bekleniyor"}</span>}
                {rsi.data?.snapshot_id && <span>Kesit {rsiSourceTime(rsi.data.observed_at)} TSİ · sürüm {rsi.data.snapshot_id.slice(0, 6)}{selected && ` · seçili ${selected}`}</span>}
            </div>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 border-b border-border bg-base/50 p-4">
            <label className="min-w-32 flex-1 space-y-1 text-xs sm:max-w-72"><span className="label-uppercase block text-[10px]">Sembol ara</span><input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0) }} placeholder={market === "BIST" ? "Örn. THYAO" : "Örn. BTCUSDT"} className="min-h-10 w-full rounded-sm border border-border bg-base px-3 font-mono text-base uppercase outline-offset-2 focus-visible:border-brand focus-visible:outline-none sm:text-xs" /></label>
            <label className="min-w-0 space-y-1 text-xs"><span className="label-uppercase block text-[10px]">İzleme listesi</span><select aria-label="İzleme listesi" value={listId} onChange={event => { setListId(event.target.value); setPage(0) }} className="min-h-10 w-full max-w-56 rounded-sm border border-border bg-base px-3 text-base focus-visible:border-brand focus-visible:outline-none sm:text-xs"><option value="">Tüm semboller</option>{watchlists.data?.watchlists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label>
            <button type="button" className={control} aria-label={`Sembol sıralaması: ${descending ? "Z–A" : "A–Z"}`} onClick={() => { setDescending(value => !value); setPage(0) }}>Sembol {descending ? "↓ Z–A" : "↑ A–Z"}</button>
            <button type="button" className={cn(control, showColumns && "border-brand/50 bg-raised")} aria-expanded={showColumns} aria-controls="rsi-column-picker" onClick={() => setShowColumns(value => !value)}>RSI sütunları <span className="ml-2 rounded-sm border border-border bg-surface px-1.5 py-0.5 font-mono">{columns.length}/16</span></button>
            {market === "BIST" && !archive && (
                <button
                    type="button"
                    aria-pressed={delayedBistPrices}
                    onClick={() => setDelayedBistPrices(v => !v)}
                    className={cn(
                        control,
                        delayedBistPrices && "border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                    )}
                >
                    {delayedBistPrices ? "Gecikmeli fiyat açık" : "Gecikmeli günlük fiyat"}
                </button>
            )}
            <button type="button" className={control} disabled={!resultRows.length} onClick={exportCsv}>CSV indir</button>
            <button type="button" className={cn(control, "border-brand/50 bg-brand/15 font-semibold text-foreground hover:bg-brand/25")} disabled={fetching} onClick={refresh}>{fetching ? "Yenileniyor…" : "Yenile"}</button>
        </div>

        {showColumns && <div id="rsi-column-picker" className="border-b border-border bg-raised/30 p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Görmek istediğiniz zaman dilimlerini seçin. En az bir sütun açık kalır.</p><div className="flex gap-2"><button type="button" className={control} onClick={() => setColumns([...ALL_RSI_COLUMNS])}>Tüm sütunlar</button><button type="button" className={control} onClick={resetView}>Görünümü sıfırla</button></div></div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
                {["Dakika", "Saat", "Gün", "Hafta", "Ay"].map(group => <fieldset key={group} className="min-w-0"><legend className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{group}</legend><div className="flex flex-wrap gap-2">{RSI_TIMEFRAMES.filter(item => item.group === group).map(item => <label key={item.id} className={cn("inline-flex min-h-11 cursor-pointer items-center gap-2 rounded border px-3 text-xs", columns.includes(item.id) ? "border-foreground/30 bg-raised" : "border-border text-muted-foreground")}><input type="checkbox" checked={columns.includes(item.id)} disabled={columns.length === 1 && columns.includes(item.id)} onChange={() => chooseColumns(toggleRsiColumn(columns, item.id))} aria-label={`RSI ${item.label} sütunu`} className="accent-foreground" /><span>{item.label}</span></label>)}</div></fieldset>)}
            </div>
        </div>}

        {(watchlists.isError || (listId && !selectedList && !watchlists.isPending) || skippedMembers > 0 || rsiStale) && <div className="space-y-2 border-b border-border bg-neutral/5 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            {watchlists.isError && <p role="alert">İzleme listeleri yenilenemedi. {selectedList ? "Son alınan liste kullanılıyor." : "Liste seçimi için yeniden deneyin."}</p>}
            {listId && !selectedList && !watchlists.isPending && <p role="status">Seçilen izleme listesi bulunamadı.</p>}
            {skippedMembers > 0 && <p>{skippedMembers} liste üyesi bu piyasanın desteklenen sembol listesinde bulunmuyor.</p>}
            {rsiStale && <p role="status">{rsiTimedOut ? "RSI isteği zaman aşımına uğradı." : "RSI yenilemesi bekleniyor."} Varsa son alınan değerler tabloda gösteriliyor.</p>}
        </div>}

        <div className="space-y-3 border-b border-border px-4 py-3 text-xs" aria-label="Tüm kapsamdaki RSI koşulları">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={control} disabled={filters.length >= columns.length} onClick={() => {
                    const period = shownColumns.find(item => !filters.some(filter => filter.period === item.id))?.id
                    if (period) setFilters(previous => [...previous, { period, min: "", max: "" }])
                }}>RSI koşulu ekle</button>
                {RSI_PRESETS.map(preset => <button key={preset.id} type="button" className={control} onClick={() => applyPreset(preset)}>{preset.label}</button>)}
                {(filters.length > 0 || sort) && <button type="button" className={control} onClick={() => { setFilters([]); setSort(null); setPage(0) }}>RSI koşullarını temizle</button>}
                <span className="text-muted-foreground">{mode === "developing" ? "Sıralama ve koşullar mevcut gelişen RSI değerlerine uygulanır. BIST gün içi sütunları kapanış kullanır." : "Sıralama ve koşullar son kapanmış RSI değerlerine uygulanır."}</span>
            </div>
            {filters.map((filter, index) => <div key={index} className="flex flex-wrap items-end gap-2">
                <label className="space-y-1"><span className="block">Zaman dilimi</span><select aria-label={`RSI koşulu ${index + 1} zaman dilimi`} className={cn(control, "bg-background")} value={filter.period} onChange={event => updateFilter(index, { period: event.target.value as RsiTimeframe })}>{shownColumns.filter(item => item.id === filter.period || !filters.some(other => other.period === item.id)).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                <label className="space-y-1"><span className="block">En az</span><input aria-label={`RSI koşulu ${index + 1} en az`} className="min-h-11 w-24 rounded border border-border bg-background px-3 text-base sm:text-xs" type="number" min="0" max="100" step="any" value={filter.min} onChange={event => updateFilter(index, { min: event.target.value })} placeholder="0" /></label>
                <label className="space-y-1"><span className="block">En çok</span><input aria-label={`RSI koşulu ${index + 1} en çok`} className="min-h-11 w-24 rounded border border-border bg-background px-3 text-base sm:text-xs" type="number" min="0" max="100" step="any" value={filter.max} onChange={event => updateFilter(index, { max: event.target.value })} placeholder="100" /></label>
                <button type="button" className={control} aria-label={`RSI koşulu ${index + 1} kaldır`} onClick={() => { setFilters(previous => previous.filter((_, position) => position !== index)); setPage(0) }}>Kaldır</button>
            </div>)}
            {invalidBounds && <p role="alert">RSI sınırlarını 0 ile 100 arasında, küçükten büyüğe girin.</p>}
            {(filtering || sort) && !invalidBounds && <p role="status">{rsi.data?.selection
                ? `${visible.matched} eşleşme · ${rsi.data.selection.evaluated} / ${rsi.data.selection.candidates} sembolde gerekli RSI var.`
                : "Tüm kapsamdaki RSI değerleri sorgulanıyor…"}</p>}
        </div>

        {archive && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-raised/50 px-4 py-2 text-xs">
                <div className="space-y-1">
                    <strong className={rsi.data?.archive_current ? "text-foreground" : "text-amber-300"}>
                        {rsi.data?.archive_current ? "Gün sonu" : "Eski arşiv"} · {archive.split("-").reverse().join(".")}
                    </strong>
                    <p className="text-muted-foreground">{mode === "closed" ? "RSI son kapanmış döneme aittir." : "Günlük ve üstü RSI gecikmeli seans fiyatını kullanır. Gün içi RSI son kapanışa aittir."} Veriler en az 15 dk gecikmeli. Son seansta {rsi.data?.intraday_count ?? 0} hissede gün içi kayıt var.</p>
                </div>
                <div className="flex flex-wrap gap-3 text-primary underline">
                    <a href="https://github.com/labyrinthmomenta/labyrinth-momentum-v2" target="_blank" rel="noopener noreferrer">Günlük arşiv ↗</a>
                    <a href="https://github.com/ceude/borsa-pano" target="_blank" rel="noopener noreferrer">Seans arşivi ↗</a>
                    <a href="https://www.kaggle.com/datasets/gokhankesler/borsa-istanbul-turkish-stock-exchange-dataset" target="_blank" rel="noopener noreferrer">2015–2021 ↗</a>
                </div>
            </div>
        )}
        {liveRsiUnavailable && !archive && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/8 px-4 py-2.5 text-xs text-muted-foreground">
                <span className="text-amber-200">
                    {market === "BIST"
                        ? rsi.data?.closed_source ? "BIST kapanış kayıtları gösteriliyor." : "BIST için 15 dakika gecikmeli kaynak yapılandırılmadı."
                        : "Canlı RSI kaynağı yapılandırılmadı."}
                    {market === "BIST" && delayedBistPrices ? " İlk 25 satır için varsa önceki günlük kapanış gösteriliyor." : ""}
                </span>
                {market === "BIST" && (
                    <button
                        type="button"
                        onClick={() => switchMarket("Kripto")}
                        className="inline-flex min-h-8 items-center rounded-sm border border-cyan-500/40 bg-cyan-500/12 px-2.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20"
                    >
                        Canlı Kripto RSI Matrisine Geç →
                    </button>
                )}
            </div>
        )}
        {rsi.data?.universe_coverage && rsi.data.universe_coverage.total > 0 && (
            <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground" aria-label="Tüm kapsam hazırlığı">
                Tüm kapsam: <strong className="text-foreground tabular-nums">{rsi.data.universe_coverage.numeric} / {rsi.data.universe_coverage.total}</strong> kayıtlı RSI hücresi
                {!!rsi.data.universe_coverage.constant && <> · {rsi.data.universe_coverage.constant} sabit fiyat</>}
                {rsi.data.universe_coverage.insufficient != null && <> · {rsi.data.universe_coverage.insufficient} yetersiz geçmiş · {Math.max(0, rsi.data.universe_coverage.total - rsi.data.universe_coverage.numeric - rsi.data.universe_coverage.insufficient - (rsi.data.universe_coverage.constant ?? 0))} eksik veya eski</>}
            </div>
        )}
        {!liveRsiUnavailable && !archive && readiness.total > 0 && <div className="space-y-1.5 border-b border-border bg-background/30 px-4 py-2.5 text-xs" aria-label="RSI hazırlık özeti">
            <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                <span className="tabular-nums">
                    <strong className="text-foreground">{readiness.numeric} / {readiness.total}</strong> hücre sayısal
                    {readiness.ready > 0 ? ` (${readiness.ready} güncel)` : ""}
                    {readiness.retained > 0 ? ` · ${readiness.retained} son kayıt` : ""}
                    {readiness.stale > 0 ? ` · ${readiness.stale} güncelliğini yitirmiş` : ""}
                    {readiness.waiting > 0 ? ` · ${readiness.waiting} hazırlanıyor` : ""}
                    {readiness.insufficient > 0 ? ` · ${readiness.insufficient} yetersiz geçmiş` : ""}
                </span>
                <span className="mono-numbers text-[11px]">Canlı hazırlık %{readiness.percent}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Sayfa RSI hazırlık oranı" aria-valuenow={readiness.percent} aria-valuemin={0} aria-valuemax={100}>
                <div className={cn("h-full transition-all", readiness.waiting === 0 ? "bg-profit" : "bg-neutral")} style={{ width: `${readiness.percent}%` }} />
            </div>
        </div>}

        {symbols.isError && <div role="alert" className="border-b border-border px-4 py-3 text-xs text-neutral">Sembol listesi alınamadı. {visible.total ? "Son alınan liste gösteriliyor; güncel olmayabilir." : "Yenile düğmesiyle tekrar deneyebilirsiniz."}</div>}
        {market === "BIST" && quotes.isError && visible.rows.length > 0 && <p role="alert" className="border-b border-border px-4 py-3 text-xs text-neutral">Fiyatlar yenilenemedi. Son alınan kayıtlar güncel olmayabilir.</p>}

        <div className="relative max-h-[min(64vh,42rem)] min-h-48 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground" role="region" aria-label="Semboller ve RSI zaman dilimleri tablosu" tabIndex={0}>
            <table className="w-full border-separate border-spacing-0 text-xs">
                <caption className="sr-only">{market === "BIST" ? "BIST sembolleri" : "Binance USDT çiftleri"}. Fiyat ve {shownColumns.length} RSI zaman dilimi.</caption>
                <colgroup span={3} />
                {columnGroups.map(group => <colgroup key={group} span={shownColumns.filter(item => item.group === group).length} />)}
                <thead className="sticky top-0 z-20 bg-raised">
                    <tr>
                        <th rowSpan={2} scope="col" aria-sort={!sort ? descending ? "descending" : "ascending" : undefined} className="sticky left-0 z-30 min-w-32 border-b border-r border-border bg-raised px-3 text-left font-medium sm:min-w-36">Sembol</th>
                        <th rowSpan={2} scope="col" className="min-w-28 border-b border-border px-3 text-right font-medium">Son fiyat <span className="block text-[10px] font-normal text-muted-foreground">{market === "BIST" ? "TRY" : "USDT"}</span></th>
                        <th rowSpan={2} scope="col" className="min-w-24 border-b border-border px-3 text-right font-medium">Değişim <span className="block text-[10px] font-normal text-muted-foreground">{market === "BIST" ? "Günlük" : "24 saat"}</span></th>
                        {columnGroups.map(group => <th key={group} scope="colgroup" colSpan={shownColumns.filter(item => item.group === group).length} className="border-b border-l border-border bg-background/40 px-2 py-1.5 text-center text-[10px] font-medium tracking-wide text-muted-foreground">{group}</th>)}
                    </tr>
                    <tr>
                        {shownColumns.map(item => <th key={item.id} scope="col" aria-label={`RSI ${item.label}`} aria-sort={sort?.period === item.id ? sort.descending ? "descending" : "ascending" : undefined} title={`RSI · ${item.label}`} className={cn("min-w-20 border-b border-l border-border px-2 text-right font-medium", sort?.period === item.id && "bg-foreground/8")}><button type="button" className="min-h-9 w-full whitespace-nowrap text-right focus-visible:outline-foreground" aria-label={`Tüm sonuçları RSI ${item.label} değerine göre sırala`} onClick={() => { setPage(0); setSort(previous => ({ period: item.id, descending: previous?.period === item.id ? !previous.descending : false })) }}>{item.short}{sort?.period === item.id && (sort.descending ? " ↓" : " ↑")}</button></th>)}
                    </tr>
                </thead>
                <tbody>
                    {!visible.rows.length && <tr><td colSpan={3 + shownColumns.length} className="h-44 px-5 py-8 text-center text-muted-foreground"><p className="text-sm font-medium">{symbols.isPending ? "Semboller yükleniyor…" : symbols.isError ? "Sembol listesine erişilemiyor" : filtering ? invalidBounds ? "RSI sınırlarını düzeltin" : rsi.isError ? "RSI sonuçları alınamadı" : rsi.data?.selection ? "Hazır RSI kayıtları arasında eşleşme yok" : "Tüm kapsam sorgulanıyor…" : search ? "Aramanızla eşleşen sembol yok" : "Bu piyasa için sembol listesi alınamadı"}</p></td></tr>}
                    {resultRows.map(symbol => {
                        const quote = archive ? undefined : quotes.data?.[`${symbol}.IS`]
                        const tick = crypto.prices[symbol]
                        const bist = market === "BIST"
                        const rsiRow = rsi.data?.rows[symbol]
                        const lastPrice = rsiRow?.last_price
                        const { marketPrice, price, change } = pricesBySymbol[symbol]
                        const received = crypto.receivedAtBySymbol[symbol]
                        const source = crypto.sourceTimeBySymbol?.[symbol]
                        const quoteNow = Math.max(quoteClock, received)
                        const liveQuote = crypto.status === "connected" && crypto.liveBySymbol?.[symbol] && received && source &&
                            quoteNow - received < 30_000 && quoteNow - source >= -5000 && quoteNow - source < 30_000
                        const stale = marketPrice == null || (frozen ? rsiStale || !trackerQuoteFresh(rsiRow?.source_time, observedAt)
                            : bist ? quotes.isError || quotes.isPaused || (quote?.state !== undefined && quote.state !== "ok") : !liveQuote)
                        const rsiPriceTime = rsiSourceTime(rsiRow?.source_time)
                        const lastRsi = rsiStale || !trackerQuoteFresh(rsiRow?.source_time, observedAt)
                        const priceTime = marketPrice == null ? [rsiSourceTime(lastPrice?.source_time), lastPrice?.source].filter(Boolean).join(" · ")
                            : frozen ? `${sourceLabel} · Kesit fiyatı ${rsiPriceTime} TSİ`
                            : bist ? [quote?.provider_time, quote?.message].filter(Boolean).join(" · ")
                            : [crypto.sourceTimeBySymbol?.[symbol] && `Kaynak ${clock.format(crypto.sourceTimeBySymbol[symbol])} TSİ`,
                                received && `Akış alımı ${clock.format(received)} TSİ`].filter(Boolean).join(" · ")
                        return <tr key={`${market}:${symbol}`} aria-selected={selected === symbol} className="group cursor-pointer even:bg-raised/25 hover:bg-raised/70 aria-selected:outline aria-selected:outline-brand"
                            onClick={event => { if (!(event.target as HTMLElement).closest("a,button")) setDetail(symbol) }}>
                            <th scope="row" className="sticky left-0 z-10 border-b border-r border-border bg-surface px-3 text-left group-hover:bg-raised">
                                <div className="flex items-center justify-between gap-1.5">
                                    {market === "Kripto" && !/^[A-Z0-9]+$/.test(symbol) ? (
                                        <div className="py-1 text-xs"><strong>{symbol}</strong><span className="block text-[10px] text-muted-foreground">Yalnız kapanış verisi</span></div>
                                    ) : <>
                                        <div className="inline-flex items-center gap-1">
                                            <button type="button" className="min-h-10 font-mono text-xs font-semibold hover:underline" aria-label={symbol + " özetini aç"} onClick={() => setDetail(symbol)}>{symbol}</button>
                                            <Link href={trackerChartHref(symbol, market)} className="inline-flex min-h-9 min-w-5 items-center justify-center text-muted-foreground hover:text-brand" aria-label={symbol + " grafiğini aç"}>↗</Link>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <Link href={trackerAlarmHref(symbol, market)} className="inline-flex min-h-7 items-center rounded-sm border border-border bg-base px-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:border-brand/50 hover:text-foreground" aria-label={`${symbol} için alarm taslağı oluştur`} title="Sunucu alarmı taslağı">Alarm</Link>
                                            <Link href={"/ai?" + new URLSearchParams({symbol,market})} className="hidden min-h-7 items-center rounded-sm border border-border bg-base px-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:border-violet-500/50 hover:text-violet-200 sm:inline-flex" aria-label={`${symbol} için AI strateji ekranını aç`} title="AI Strateji Laboratuvarı">AI</Link>
                                        </div>
                                    </>}
                                </div>
                            </th>
                            <td className="border-b border-border px-3 py-2 text-right" title={priceTime || undefined}>{rsiRow?.adjustment_unverified && <span className="block text-[10px] text-amber-300" title="Arşiv ile son fiyatın ölçeği doğrulanamadı.">Fiyat uyumsuzluğu</span>}<FlashPrice price={price}>{trackerNumber(price)}</FlashPrice>{price != null && stale && <span className="block text-[10px] text-neutral">{lastPrice?.source === "bist_delayed" ? `Gecikmeli · ${rsiSourceTime(lastPrice.source_time)} TSİ` : rsiRow?.archive_date ? `${rsiRow.archive_current ? "Kapanış" : "Eski"} · ${rsiRow.archive_date.split("-").reverse().join(".")}` : marketPrice == null && lastPrice?.kind === "closed" ? "Son kapanış" : bist && delayedBistPrices && marketPrice != null ? "Gecikmeli özet" : "Son kayıt"}</span>}
                                {frozen && !bist && !!liveQuote && tick && <span className="block text-[10px] text-muted-foreground" title={`Binance Spot · ${clock.format(source)} TSİ`}>Akış {trackerNumber(tick.price)}</span>}
                                {frozen && bist && delayedBistPrices && quote?.value != null && <span className="block text-[10px] text-muted-foreground" title={quote.provider_time ?? undefined}>Gecikmeli özet {trackerNumber(quote.value)}</span>}
                            </td>
                            <td className={cn("border-b border-border px-4 py-3 text-right font-mono tabular-nums", change == null || !Number.isFinite(change) ? "text-muted-foreground" : change >= 0 ? "text-profit" : "text-loss")}>{trackerNumber(change)}{change != null && Number.isFinite(change) ? "%" : ""}</td>
                            {shownColumns.map(item => {
                                const cell = rsiRow?.cells[item.id]
                                const warmup = cell?.last ?? cell
                                const warning = warmup?.warmup_short ? `Yaklaşık değer · ${warmup.warmup_bars} mum (100 mumdan az)` : null
                                const cellStatus = rsiDisplayStatus(cell, lastRsi)
                                const timestamp = cell?.last ? rsiSourceTime(cell.last.bar_end ?? cell.last.bar_time)
                                    : cell?.status === "ready" || cell?.status === "stale" ? rsiPriceTime : rsiSourceTime(cell?.bar_time)
                                const acquired = rsiSourceTime(cell?.last?.received_at ?? cell?.received_at)
                                const cellSource = cell?.last?.source ?? cell?.source ?? cell?.closed_source ?? rsi.data?.source
                                const tradeTime = rsiSourceTime(cell?.last?.source_time ?? cell?.source_time)
                                const numericVal = rsiDisplayValue(cell)
                                const value = numericVal?.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) ?? "—"
                                const priceLabel = (cell?.status === "ready" || cell?.status === "stale") && rsiRow?.price != null
                                    ? `Hesaplanan fiyat ${trackerNumber(rsiRow.price)}` : null
                                const activeReady = cell?.status === "ready" && !lastRsi && cell.value != null
                                const highlight = activeReady || (cell?.last?.current && !rsiStale && !(cell.last.kind === "candle" && cell.last.source === "binance_spot" && lastRsi))
                                const tint = highlight && numericVal != null
                                    ? numericVal <= 25
                                        ? "bg-emerald-500/20 text-emerald-200 font-semibold"
                                        : numericVal <= 30
                                            ? "bg-sky-500/15 text-sky-200 font-medium"
                                            : numericVal >= 80
                                                ? "bg-rose-500/20 text-rose-200 font-semibold"
                                                : numericVal >= 70
                                                    ? "bg-amber-500/15 text-amber-200 font-medium"
                                                    : "text-foreground"
                                    : "text-muted-foreground"
                                return <td key={item.id} className={cn("border-b border-l border-border/60 px-3 py-2 text-right transition-colors", tint)} title={[cellStatus, warning ?? (warmup?.warmup_bars && `${warmup.warmup_bars} mum`), timestamp && `${cell?.last?.bar_end ? "Mum sonu" : "Veri"} ${timestamp} TSİ`, tradeTime && `İşlem ${tradeTime} TSİ`, acquired && `Alım ${acquired} TSİ`, cellSource && `Kaynak ${cellSource}`, priceLabel].filter(Boolean).join(" · ")}>
                                    <span className="block font-mono text-sm tabular-nums">{warning && <span className="text-amber-300" aria-label={warning}>≈ </span>}{value}</span>
                                    <span className={activeReady ? "sr-only" : "block text-[10px] leading-tight"}>{cellStatus}</span>
                                </td>
                            })}
                        </tr>
                    })}
                </tbody>
            </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <p>{tracked.length ? `${visible.page * size + 1}–${visible.page * size + tracked.length} / ${visible.matched}` : "0 sembol"}</p>
                <label className="flex items-center gap-2">Sayfa başına sembol
                    <select className={control} aria-label="Sayfa başına sembol" value={size} onChange={event => { setSize(Number(event.target.value) as TrackerPageSize); setPage(0) }}>
                        {TRACKER_PAGE_SIZES.map(value => <option key={value} value={value}>{value}</option>)}
                    </select>
                </label>
            </div>
            {market === "Kripto" && size > TRACKER_PAGE_SIZE && <p className="text-xs text-muted-foreground">Canlı RSI sırayla 25 sembollük gruplarda hazırlanır.</p>}
            <nav aria-label="Takipçi sayfaları" className="flex items-center gap-3"><button type="button" className={control} disabled={visible.page === 0 || rsi.isFetching} onClick={() => setPage(visible.page - 1, rsi.data?.snapshot_id)}>Önceki</button><span className="font-mono text-xs">{visible.page + 1} / {visible.pages}</span><button type="button" className={control} disabled={visible.page + 1 >= visible.pages || rsi.isFetching} onClick={() => setPage(visible.page + 1, rsi.data?.snapshot_id)}>Sonraki</button></nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border bg-base/40 px-4 py-2 text-[11px] text-muted-foreground">
            <div className="flex flex-wrap items-center gap-3">
                {rsi.data?.closed_source && !archive && <span>Kapanış kaynağı · {rsi.data.closed_source}</span>}
                <span className="inline-flex items-center gap-1 text-emerald-300"><span className="h-2 w-2 rounded-xs bg-emerald-500/40" />RSI ≤ 25 Güçlü aşırı satım</span>
                <span className="inline-flex items-center gap-1 text-sky-300"><span className="h-2 w-2 rounded-xs bg-sky-500/40" />RSI ≤ 30</span>
                <span className="inline-flex items-center gap-1 text-amber-300"><span className="h-2 w-2 rounded-xs bg-amber-500/40" />RSI ≥ 70</span>
                <span className="inline-flex items-center gap-1 text-rose-300"><span className="h-2 w-2 rounded-xs bg-rose-500/40" />RSI ≥ 80 Güçlü aşırı alım</span>
            </div>
        </div>
    </section>
    </div>
}
