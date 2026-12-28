"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
    BarChart3, ChevronDown, Eye, EyeOff, LineChart, Maximize2, Minimize2,
    PanelRightClose, PanelRightOpen, Pencil, Search, Settings2, Trash2, TrendingDown, TrendingUp, Zap,
} from "lucide-react"
import { IconButton } from "@/components/ui/icon-button"
import { CHART_LAYOUTS, type ChartLayout } from "@/lib/chart-comparison"
import { AVAILABLE_INDICATORS } from "@/lib/indicators"
import { finiteNumber } from "@/lib/market-feed"
import { cn } from "@/lib/utils"
import {
    BIST_ALLOWED_TIMEFRAMES, CRYPTO_WATCHLIST, QUICK_TIMEFRAMES, TIMEFRAME_CATEGORIES,
    type ActiveIndicator, type MarketType,
} from "./chart-constants"

interface ChartTopToolbarProps {
    chartControls?: ReactNode
    symbol: string
    marketType: MarketType
    timeframe: string
    timeZoneLabel: string
    dataSource: string
    referenceChart?: boolean
    symbolSearch: {
        open: boolean
        query: string
        bistSymbols?: string[]
        cryptoSymbols?: string[]
        onOpenChange: (open: boolean) => void
        onQueryChange: (value: string) => void
        onSelect: (symbol: string, market: MarketType) => void
    }
    quote: {
        price?: number | null
        change?: number | null
        percentage?: number | null
        bist?: { title: string; time: string }
        crypto?: { live: boolean; time: string; receivedTime: string }
    }
    activeIndicators: ActiveIndicator[]
    onTimeframeChange: (timeframe: string) => void
    indicatorActions: {
        add: (id: string) => void
        remove: (id: string) => void
        toggleVisibility: (id: string) => void
        openSettings: (id: string) => void
    }
    drawingOpen: boolean
    watchlistOpen: boolean
    fullscreen: boolean
    comparison?: {
        layout: ChartLayout
        onLayoutChange: (layout: ChartLayout) => void
        syncCursor: boolean
        onToggleCursor: () => void
    }
    onToggleDrawing: () => void
    onToggleWatchlist: () => void
    onToggleFullscreen: () => void
}

export function ChartTopToolbar({
    chartControls, symbol, marketType, timeframe, timeZoneLabel, dataSource, referenceChart = false, symbolSearch, quote, activeIndicators,
    onTimeframeChange, indicatorActions, drawingOpen, watchlistOpen, fullscreen, comparison,
    onToggleDrawing, onToggleWatchlist, onToggleFullscreen,
}: ChartTopToolbarProps) {
    const [showTimeframeMenu, setShowTimeframeMenu] = useState(false)
    const [showIndicatorSearch, setShowIndicatorSearch] = useState(false)
    const [indicatorSearchQuery, setIndicatorSearchQuery] = useState("")
    const { open, query, bistSymbols, cryptoSymbols, onOpenChange, onQueryChange, onSelect } = symbolSearch

    const searchMenu = useRef<HTMLDivElement>(null)
    const timeframeMenu = useRef<HTMLDivElement>(null)
    const indicatorMenu = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (!open && !showTimeframeMenu && !showIndicatorSearch) return
        function dismiss(event: Event) {
            if (event instanceof KeyboardEvent && event.key !== "Escape") return
            const target = event instanceof KeyboardEvent ? null : event.target as Node
            if (open && !searchMenu.current?.contains(target)) onOpenChange(false)
            if (!timeframeMenu.current?.contains(target)) setShowTimeframeMenu(false)
            if (!indicatorMenu.current?.contains(target)) setShowIndicatorSearch(false)
        }
        document.addEventListener("pointerdown", dismiss)
        document.addEventListener("keydown", dismiss)
        return () => {
            document.removeEventListener("pointerdown", dismiss)
            document.removeEventListener("keydown", dismiss)
        }
    }, [open, showTimeframeMenu, showIndicatorSearch, onOpenChange])

    const filteredSymbols = useMemo(() => {
        const bist = (bistSymbols ?? []).map(symbol => ({ symbol, name: symbol, market: "BIST" as const }))
        const crypto = (cryptoSymbols ?? CRYPTO_WATCHLIST).map(symbol => ({ symbol, name: symbol.replace("USDT", ""), market: "Kripto" as const }))
        const all = [...bist, ...crypto]
        if (!query) return all.slice(0, 30)
        const search = query.toLowerCase()
        return all.filter(item => item.symbol.toLowerCase().includes(search) || item.name.toLowerCase().includes(search)).slice(0, 30)
    }, [query, bistSymbols, cryptoSymbols])

    const filteredIndicators = useMemo(() => {
        if (!indicatorSearchQuery) return AVAILABLE_INDICATORS
        const search = indicatorSearchQuery.toLowerCase()
        return AVAILABLE_INDICATORS.filter(item => item.name.toLowerCase().includes(search) || item.shortName.toLowerCase().includes(search))
    }, [indicatorSearchQuery])

    const availableTimeframeCategories = useMemo(() => marketType === "BIST"
        ? TIMEFRAME_CATEGORIES.map(category => ({
            ...category, items: category.items.filter(item => BIST_ALLOWED_TIMEFRAMES.has(item.value)),
        })).filter(category => category.items.length > 0)
        : TIMEFRAME_CATEGORIES, [marketType])
    const availableQuickTimeframes = useMemo(() => marketType === "BIST"
        ? QUICK_TIMEFRAMES.filter(item => BIST_ALLOWED_TIMEFRAMES.has(item.value))
        : QUICK_TIMEFRAMES, [marketType])

    const isPositive = (quote.percentage ?? 0) >= 0

    function addIndicator(id: string) {
        indicatorActions.add(id)
        setShowIndicatorSearch(false)
        setIndicatorSearchQuery("")
    }

    return (
        <div className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-border/30">
            {/* Symbol Selector */}
            <div className="flex flex-wrap items-center gap-4">
                <div ref={searchMenu} className="relative">
                    <button
                        aria-label={`Sembol seç: ${symbol} (${marketType})`}
                        aria-expanded={open}
                        onClick={() => onOpenChange(!open)}
                        className="flex items-center gap-2 px-4 py-2 rounded-sm bg-card/50 hover:bg-card border border-border/50 hover:border-primary/30 transition-all"
                    >
                        <BarChart3 className="h-4 w-4 text-primary" />
                        <span className="text-lg font-bold">{symbol}</span>
                        <span className={cn(
                            "text-xs px-2 py-0.5 rounded-full font-medium",
                            marketType === "BIST" ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                        )}>{marketType}</span>
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    </button>

                    {open && (
                        <div className="absolute top-full left-0 mt-2 w-96 max-w-[calc(100vw-40px)] glass-panel z-50 overflow-hidden">
                            <div className="p-3 border-b border-border/30">
                                <div className="relative">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                    <input
                                        type="text"
                                        value={query}
                                        onChange={(e) => onQueryChange(e.target.value)}
                                        placeholder="Sembol ara..."
                                        className="w-full pl-10 pr-4 py-2 bg-background/50 border border-border/50 rounded-sm text-sm focus:outline-none focus:border-primary/50"
                                        autoFocus
                                    />
                                </div>
                            </div>
                            <div className="max-h-80 overflow-y-auto">
                                {filteredSymbols.map((s, index) => (
                                    <button
                                        key={`${s.symbol}-${s.market}-${index}`}
                                        onClick={() => onSelect(s.symbol, s.market)}
                                        className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-muted/30 transition-colors"
                                    >
                                        <div className="flex items-center gap-3">
                                            <span className={cn("w-2 h-2 rounded-full", s.market === "BIST" ? "bg-primary" : "bg-muted-foreground")} />
                                            <span className="font-medium">{s.symbol}</span>
                                        </div>
                                        <span className={cn("text-xs px-2 py-0.5 rounded-full", s.market === "BIST" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>{s.market}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Price Info */}
                <div className={referenceChart ? "hidden" : "flex flex-col"}>
                    <span className="text-2xl font-bold mono-numbers">
                        {finiteNumber(quote.price)
                            ? `${marketType === "Kripto" ? "$" : "₺"}${quote.price.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: marketType === "Kripto" ? 4 : 2 })}`
                            : "—"}
                    </span>
                    {quote.bist && <span className="text-xs text-muted-foreground"
                        title={quote.bist.title}>
                        Son kayıt{quote.bist.time && ` · ${quote.bist.time} TSİ`}
                    </span>}
                    {quote.crypto && <span className="text-xs text-muted-foreground"
                        title={quote.crypto.receivedTime ? `Tarayıcı alımı ${quote.crypto.receivedTime} UTC` : undefined}>
                        {quote.crypto.live ? "Binance" : "Binance · Son kayıt"}
                        {quote.crypto.time && ` · ${quote.crypto.time} UTC`}
                    </span>}
                    {finiteNumber(quote.percentage) && <div
                        title={quote.crypto ? "24 saatlik değişim" : quote.bist ? "Günlük değişim" : "Mum değişimi"}
                        className={cn("flex items-center gap-1.5 text-sm", isPositive ? "text-profit" : "text-loss")}>
                        {isPositive ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                        {quote.change != null && <span className="font-medium mono-numbers">{isPositive ? "+" : ""}{quote.change.toFixed(2)}</span>}
                        <span className="mono-numbers">({isPositive ? "+" : ""}{quote.percentage.toFixed(2)}%)</span>
                    </div>}
                </div>
            </div>

            {/* Timeframe & Controls */}
            <div className="flex flex-wrap items-center gap-3">
                <span className="rounded border border-border px-2 py-1 text-xs text-muted-foreground">{timeZoneLabel}</span>
                {chartControls}
                {/* Quick Timeframes */}
                <div className="flex items-center bg-muted/30 rounded-sm p-1">
                    {availableQuickTimeframes.map((tf) => (
                        <button
                            key={tf.value}
                            onClick={() => onTimeframeChange(tf.value)}
                            className={cn(
                                "px-3 py-1.5 rounded-sm text-sm font-medium transition-all",
                                timeframe === tf.value ? "bg-raised text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                            )}
                        >{tf.label}</button>
                    ))}
                    <div ref={timeframeMenu} className="sm:relative">
                        <IconButton
                            onClick={() => setShowTimeframeMenu(!showTimeframeMenu)}
                            className="px-2 py-1.5 rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted/50"
                            label={showTimeframeMenu ? "Zaman dilimi menüsünü kapat" : "Zaman dilimi menüsünü aç"}
                            aria-expanded={showTimeframeMenu}
                        >
                            <ChevronDown className="h-4 w-4" />
                        </IconButton>
                        {showTimeframeMenu && (
                            <div className="absolute inset-x-2 top-full z-50 mt-2 overflow-hidden glass-panel sm:left-auto sm:right-0 sm:w-64">
                                {availableTimeframeCategories.map((cat) => (
                                    <div key={cat.category}>
                                        <div className="px-3 py-2 text-xs font-semibold text-muted-foreground bg-muted/30">{cat.category}</div>
                                        <div className="grid grid-cols-3 gap-1 p-2">
                                            {cat.items.map((tf) => (
                                                <button
                                                    key={tf.value}
                                                    onClick={() => { onTimeframeChange(tf.value); setShowTimeframeMenu(false) }}
                                                    className={cn("px-2 py-1.5 rounded text-sm font-medium transition-all", timeframe === tf.value ? "bg-primary/20 text-primary" : "hover:bg-muted/50")}
                                                    title={tf.description}
                                                >{tf.label}</button>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Tools */}
                <div className={cn("items-center gap-1 bg-muted/30 rounded-sm p-1", referenceChart ? "hidden" : "flex")}>
                    <div ref={indicatorMenu} className="sm:relative">
                        <IconButton
                            onClick={() => setShowIndicatorSearch(!showIndicatorSearch)}
                            className={cn("p-2 rounded-sm transition-all", activeIndicators.length > 0 ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-muted/50")}
                            label={showIndicatorSearch ? "İndikatör menüsünü kapat" : "İndikatör menüsünü aç"}
                            aria-expanded={showIndicatorSearch}
                        >
                            <LineChart className="h-4 w-4" />
                        </IconButton>
                        {showIndicatorSearch && (
                            <div className="absolute inset-x-2 top-full z-50 mt-2 max-h-[55dvh] overflow-y-auto glass-panel sm:left-auto sm:right-0 sm:w-80">
                                <div className="p-3 border-b border-border/30">
                                    <div className="relative">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                        <input type="text" value={indicatorSearchQuery} onChange={(e) => setIndicatorSearchQuery(e.target.value)} placeholder="İndikatör ara..." className="w-full pl-10 pr-4 py-2 bg-background/50 border border-border/50 rounded-sm text-sm focus:outline-none focus:border-primary/50" autoFocus />
                                    </div>
                                </div>
                                {activeIndicators.length > 0 && (
                                    <div className="p-2 border-b border-border/30">
                                        <div className="text-xs text-muted-foreground mb-2 px-2">Aktif İndikatörler</div>
                                        {activeIndicators.map((ind) => (
                                            <div key={ind.id} className="flex items-center justify-between px-2 py-1.5 rounded hover:bg-muted/30">
                                                <span className={cn("text-sm font-medium", !ind.visible && "opacity-50")}>{ind.meta.shortName} {ind.params.period}</span>
                                                <div className="flex items-center gap-1">
                                                    <IconButton
                                                        onClick={() => indicatorActions.toggleVisibility(ind.id)}
                                                        className="text-muted-foreground hover:text-foreground"
                                                        label={ind.visible ? `${ind.meta.shortName} göstergesini gizle` : `${ind.meta.shortName} göstergesini göster`}
                                                    >
                                                        {ind.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                                                    </IconButton>
                                                    {ind.meta.paramSchema && ind.meta.paramSchema.length > 0 && (
                                                        <IconButton
                                                            onClick={() => indicatorActions.openSettings(ind.id)}
                                                            className="text-muted-foreground hover:text-primary"
                                                            label={`${ind.meta.shortName} ayarlarını aç`}
                                                        >
                                                            <Settings2 className="h-4 w-4" />
                                                        </IconButton>
                                                    )}
                                                    <IconButton onClick={() => indicatorActions.remove(ind.id)} className="text-muted-foreground hover:text-loss" label={`${ind.meta.shortName} göstergesini kaldır`}>
                                                        <Trash2 className="h-4 w-4" />
                                                    </IconButton>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <div className="max-h-60 overflow-y-auto p-2">
                                    {filteredIndicators.map((ind) => (
                                        <button
                                            key={ind.id}
                                            onClick={() => addIndicator(ind.id)}
                                            disabled={activeIndicators.length >= 24}
                                            className={cn("w-full flex items-center justify-between px-3 py-2 rounded-sm transition-colors text-left", activeIndicators.length >= 24 ? "opacity-50 cursor-not-allowed bg-muted/20" : "hover:bg-muted/30")}
                                        >
                                            <div>
                                                <div className="font-medium text-sm">{ind.shortName}{ind.isOverlay && ind.name !== ind.shortName ? " · " + ind.name : ""}</div>
                                                <div className="text-xs text-muted-foreground">{ind.description}</div>
                                            </div>
                                            {ind.isOverlay && <span className="text-xs px-2 py-0.5 rounded bg-secondary/20 text-secondary">Fiyat</span>}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                    <button
                        data-drawing-toggle onClick={onToggleDrawing}
                        className={cn("flex items-center gap-1.5 rounded-md px-2 py-2 text-xs transition-all", drawingOpen ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-muted/50")}
                        aria-label="26 çizim aracını aç"
                        aria-expanded={drawingOpen}
                    >
                        <Pencil className="h-4 w-4" />
                        <span>Çizimler</span><span className="rounded bg-muted px-1 text-[10px]">26</span>
                    </button>
                </div>

                <div className="flex items-center gap-2 px-3 py-1.5 bg-muted/30 rounded-sm text-xs">
                    <Zap className="h-3 w-3 text-primary animate-pulse" />
                    <span className="text-muted-foreground">{dataSource}</span>
                </div>

                {comparison && <div className="flex flex-wrap items-center gap-1.5">
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        Yerleşim
                        <select value={comparison.layout} aria-label="Grafik yerleşimi" onChange={event => comparison.onLayoutChange(event.target.value as ChartLayout)}
                            className="min-h-9 rounded border border-border/60 bg-input px-2 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-primary">
                            {CHART_LAYOUTS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </label>
                    {!referenceChart && comparison.layout !== "single" && <button type="button" aria-pressed={comparison.syncCursor} onClick={comparison.onToggleCursor}
                        className={cn("min-h-9 rounded border border-border/60 px-2 text-xs hover:bg-muted", comparison.syncCursor ? "text-primary" : "text-muted-foreground")}>
                        İmleci eşitle
                    </button>}
                </div>}

                <IconButton
                    onClick={onToggleWatchlist}
                    className={cn("p-2 rounded-sm transition-all bg-muted/30 hover:bg-muted/50", watchlistOpen && "text-primary")}
                    label={watchlistOpen ? "İzleme panelini gizle" : "İzleme panelini göster"}
                >
                    {watchlistOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
                </IconButton>

                <IconButton
                    onClick={onToggleFullscreen}
                    className="p-2 rounded-sm bg-muted/30 hover:bg-muted/50 hover:text-primary transition-all"
                    label={fullscreen ? "Grafiği küçült" : "Grafiği tam ekran yap"}
                >
                    {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </IconButton>
            </div>
        </div>
    )
}
