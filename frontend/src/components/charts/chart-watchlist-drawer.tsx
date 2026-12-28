"use client"

import Link from "next/link"
import {
    ArrowUpRight, Bell, ChevronDown, Copy, FolderOpen, MoreHorizontal, Pencil, Plus,
    RefreshCw, Share2, Trash2, Upload, X,
} from "lucide-react"
import { IconButton } from "@/components/ui/icon-button"
import { cn } from "@/lib/utils"
import { ALARM_INDICATOR_OPTIONS, ALARM_TIMEFRAME_OPTIONS, type WatchlistAlarmRule } from "@/lib/watchlist-alarms"
import { WATCHLIST_UTILITY_ITEMS, type MarketType, type RightUtilityPanelId, type WatchlistModel } from "./chart-constants"
import { ServerWatchlistPanel } from "./server-watchlist-panel"

export type ChartWatchlistSource = "server" | "local"

interface WatchlistQuote {
    priceText: string
    change: number
    status?: string
    providerTime?: string | null
}

interface ChartWatchlistDrawerProps {
    symbol: string
    marketType: MarketType
    sessionKey: string
    catalogs: { bist: readonly string[]; crypto: readonly string[] }
    delayedBistEnabled: boolean
    source: ChartWatchlistSource
    onSourceChange: (source: ChartWatchlistSource) => void
    onSelect: (symbol: string, market: MarketType) => void
    local: {
        lists: WatchlistModel[]
        activeList: WatchlistModel | null
        activeId: string
        switcherOpen: boolean
        menuOpen: boolean
        panel: RightUtilityPanelId | null
        symbolCount: number
        rules: WatchlistAlarmRule[]
        notice: string | null
        cryptoQuotes: ReadonlyMap<string, WatchlistQuote>
        bistQuotes: ReadonlyMap<string, WatchlistQuote>
    }
    actions: {
        toggleSwitcher: () => void
        toggleMenu: () => void
        selectList: (id: string) => void
        selectPanel: (panel: RightUtilityPanelId | null) => void
        addSymbol: () => void
        removeRow: (index: number) => void
        refreshQuotes: () => void
        shareList: () => void
        copyList: () => void
        renameList: () => void
        clearList: () => void
        deleteList: () => void
        createList: () => void
        openListSwitcher: () => void
        toggleListAlerts: () => void
        toggleAlarmRule: (id: string) => void
        removeAlarmRule: (id: string) => void
        updateNotes: (notes: string) => void
        addNoteTimestamp: () => void
        copyNotes: () => void
        clearNotes: () => void
    }
    layout: {
        fullscreen: boolean
        indicatorCount: number
        overlayCount: number
        hideDrawer: () => void
        toggleFullscreen: () => void
        openDrawing: () => void
        hidePaneIndicators: () => void
        showAllIndicators: () => void
        resetIndicators: () => void
    }
}

export function ChartWatchlistDrawer({
    symbol, marketType, sessionKey, catalogs, delayedBistEnabled, source, onSourceChange, onSelect, local, actions, layout,
}: ChartWatchlistDrawerProps) {
    return (
        <div className="relative flex h-[min(70dvh,560px)] min-h-0 w-full shrink-0 flex-col border-t border-border bg-surface text-foreground lg:h-auto lg:w-[var(--watch-width,326px)] lg:border-l lg:border-t-0 xl:w-[var(--watch-width,358px)] 2xl:w-[var(--watch-width,382px)]">
            <button type="button" aria-label="İzleme paneli genişliği" title="Sürükleyin veya ok tuşlarını kullanın"
                className="absolute -left-1 top-0 z-30 hidden h-full w-2 cursor-col-resize touch-none bg-transparent hover:bg-primary/40 focus-visible:bg-primary/40 lg:block"
                onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
                onPointerMove={event => {
                    const parent = event.currentTarget.parentElement
                    if (!parent || !event.currentTarget.hasPointerCapture(event.pointerId)) return
                    parent.style.setProperty("--watch-width", Math.max(300, Math.min(window.innerWidth * 0.48, parent.getBoundingClientRect().right - event.clientX)) + "px")
                }}
                onKeyDown={event => {
                    const parent = event.currentTarget.parentElement
                    if (!parent || !["ArrowLeft", "ArrowRight"].includes(event.key)) return
                    event.preventDefault()
                    parent.style.setProperty("--watch-width", Math.max(300, Math.min(window.innerWidth * 0.48, parent.offsetWidth + (event.key === "ArrowLeft" ? 20 : -20))) + "px")
                }}
                onDoubleClick={event => event.currentTarget.parentElement?.style.removeProperty("--watch-width")} />
            {source === "server" ? (
                <ServerWatchlistPanel key={sessionKey} catalogs={catalogs} symbol={symbol} market={marketType} onSelect={onSelect}
                    onLocal={() => onSourceChange("local")} delayedBistEnabled={delayedBistEnabled} />
            ) : <>
                <button type="button" onClick={() => onSourceChange("server")} className="flex h-10 items-center gap-2 border-b border-border px-3 text-xs font-semibold hover:bg-raised"><ChevronDown className="size-4 rotate-90" />Sunucu listeleri</button>
                <LocalChartWatchlist symbol={symbol} marketType={marketType} onSelect={onSelect} local={local} actions={actions} layout={layout} />
            </>}
        </div>
    )
}

type LocalChartWatchlistProps = Pick<ChartWatchlistDrawerProps, "symbol" | "marketType" | "onSelect" | "local" | "actions" | "layout">

function LocalChartWatchlist({ symbol, marketType, onSelect, local, actions, layout }: LocalChartWatchlistProps) {
    return (
        <div className="flex min-h-0 flex-1">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <p className="border-b border-border px-3 py-2 text-[11px] text-muted-foreground">Bu listeler yalnız bu tarayıcıda saklanır. Sunucu listelerini etkilemez; alarm merkezinden elle kopyalayabilirsiniz.</p>
                <div className="relative flex items-center gap-1 px-2 py-2 border-b border-border">
                    <div className="relative">
                        <button
                            onClick={actions.toggleSwitcher}
                            className="flex items-center gap-1 rounded-sm border border-border bg-raised px-2.5 py-1.5 text-sm font-semibold hover:bg-overlay"
                        >
                            <span>{local.activeList?.name || "İzleme Listesi"}</span>
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                        </button>
                        {local.switcherOpen && (
                            <div className="absolute left-0 top-full mt-2 w-64 rounded-sm border border-border bg-overlay z-50">
                                <div className="border-b border-border px-3 py-2 text-xs text-muted-foreground">
                                    Son kullanilan listeler
                                </div>
                                <div className="max-h-72 overflow-y-auto py-1">
                                    {local.lists.map((watchlist) => (
                                        <button
                                            key={watchlist.id}
                                            onClick={() => actions.selectList(watchlist.id)}
                                            className={cn(
                                                "w-full px-3 py-2 text-left text-sm hover:bg-raised",
                                                watchlist.id === local.activeId && "bg-raised text-primary"
                                            )}
                                        >
                                            {watchlist.name}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    <IconButton
                        onClick={actions.addSymbol}
                        className="flex h-7 w-7 items-center justify-center rounded-sm hover:bg-raised text-muted-foreground"
                        label="Listeye sembol ekle"
                    >
                        <Plus className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                        onClick={actions.refreshQuotes}
                        className="flex h-7 w-7 items-center justify-center rounded-sm hover:bg-raised text-muted-foreground"
                        label="Veriyi yenile"
                    >
                        <RefreshCw className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                        onClick={actions.toggleMenu}
                        className="flex h-7 w-7 items-center justify-center rounded-sm hover:bg-raised text-muted-foreground"
                        label="Liste menüsünü aç"
                    >
                        <MoreHorizontal className="h-4 w-4" />
                    </IconButton>

                    {local.menuOpen && (
                        <div className="absolute left-2 top-full mt-2 w-72 rounded-sm border border-border bg-overlay z-50 overflow-hidden">
                            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                                <span className="text-sm font-medium">Paylasim listesi</span>
                                <Link href="/alarms" className="inline-flex min-h-11 items-center gap-1 px-2 text-xs hover:bg-raised">
                                    <Bell className="h-4 w-4" aria-hidden="true" /> Sunucu alarmları
                                </Link>
                            </div>
                            <div className="p-1">
                                <button onClick={actions.shareList} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><Share2 className="h-4 w-4" /> Listeyi paylas</button>
                                <button onClick={actions.copyList} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><Copy className="h-4 w-4" /> Kopya olustur</button>
                                <button onClick={actions.renameList} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><Pencil className="h-4 w-4" /> Yeni ad ver</button>
                                <button onClick={actions.clearList} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><Trash2 className="h-4 w-4" /> Sembolleri temizle</button>
                                <button onClick={actions.deleteList} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm text-loss hover:bg-loss/10"><Trash2 className="h-4 w-4" /> Listeyi sil</button>
                                <div className="my-1 border-t border-border" />
                                <button onClick={actions.createList} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><Plus className="h-4 w-4" /> Yeni liste olustur</button>
                                <button onClick={actions.openListSwitcher} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><FolderOpen className="h-4 w-4" /> Listeyi yukle</button>
                                <button onClick={actions.addSymbol} className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><Upload className="h-4 w-4" /> Sembol ekle</button>
                                <Link href="/alarms" className="w-full flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-raised"><ArrowUpRight className="h-4 w-4" /> Alarmlar sayfasi</Link>
                            </div>
                            <div className="border-t border-border px-3 py-2">
                                <div className="mb-1 text-[11px] text-muted-foreground uppercase">Son kullanilanlar</div>
                                <div className="space-y-1">
                                    {local.lists.slice(0, 5).map((watchlist) => (
                                        <button
                                            key={`recent-${watchlist.id}`}
                                            onClick={() => actions.selectList(watchlist.id)}
                                            className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-raised"
                                        >
                                            {watchlist.name}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-[1.4fr_1fr_0.8fr] items-center gap-2 border-b border-border px-3 py-2 text-[11px] uppercase text-muted-foreground">
                    <span>Sembol</span>
                    <span className="text-right">Son</span>
                    <span className="text-right">Deg%</span>
                </div>

                <div className="flex-1 overflow-y-auto">
                    {(local.activeList?.rows || []).length === 0 && (
                        <div className="px-3 py-4 text-sm text-muted-foreground">
                            Liste bos. <button className="text-primary hover:underline" onClick={actions.addSymbol}>Sembol ekle</button>
                        </div>
                    )}
                    {(local.activeList?.rows || []).map((row, index) => {
                        if (row.kind === "section") {
                            return (
                                <div key={row.id} className="px-3 py-2 border-t border-border text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {row.title}
                                </div>
                            )
                        }

                        const quote =
                            row.marketType === "Kripto"
                                ? local.cryptoQuotes.get(row.rawSymbol)
                                : local.bistQuotes.get(row.rawSymbol)
                        const displaySymbol =
                            row.marketType === "Kripto"
                                ? row.rawSymbol.replace("USDT", "/USD")
                                : row.rawSymbol
                        const change = quote?.change ?? Number.NaN
                        const priceText = quote?.priceText ?? "---"
                        const quoteStatus = row.marketType === "Kripto" ? "Binance · USDT" : local.bistQuotes.get(row.rawSymbol)?.status || "BIST veri kaynağı yok"
                        const quoteTime = row.marketType === "BIST" ? local.bistQuotes.get(row.rawSymbol)?.providerTime : null

                        return (
                            <div
                                key={`${row.marketType}-${row.rawSymbol}-${index}`}
                                className={cn(
                                    "group grid grid-cols-[1.4fr_1fr_0.8fr_20px] items-center gap-2 px-3 py-2 transition-colors hover:bg-raised",
                                    symbol === row.rawSymbol && marketType === row.marketType && "bg-raised"
                                )}
                            >
                                <button
                                    onClick={() => onSelect(row.rawSymbol, row.marketType)}
                                    className="truncate text-left text-sm font-medium"
                                    title={`${row.rawSymbol} (${row.marketType}) · ${quoteStatus}${quoteTime ? ` · ${quoteTime}` : ""}`}
                                >
                                    {displaySymbol}
                                    <span className="block truncate text-[10px] font-normal text-muted-foreground">{quoteStatus}</span>
                                </button>
                                <span className="text-right text-sm font-mono tabular-nums">{priceText}</span>
                                <span className={cn("text-right text-sm font-mono tabular-nums", !Number.isFinite(change) ? "text-muted-foreground" : change >= 0 ? "text-profit" : "text-loss")}>
                                    {Number.isFinite(change) ? `${change >= 0 ? "+" : ""}${change.toFixed(2)}%` : "—"}
                                </span>
                                <IconButton
                                    onClick={() => actions.removeRow(index)}
                                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-loss transition-opacity"
                                    label={`${row.rawSymbol} satırını kaldır`}
                                >
                                    <X className="h-3.5 w-3.5" />
                                </IconButton>
                            </div>
                        )
                    })}
                </div>

                <p className="border-t border-border px-3 py-2 text-[10px] text-muted-foreground">BIST fiyatları açık listedeki ilk 50 sembol için izlenir. Gerçek zamanlı veri kabulü doğrulanmadı.</p>
                {local.notice && (
                    <div className="border-t border-border px-3 py-2 text-xs text-primary">
                        {local.notice}
                    </div>
                )}

                {local.panel && (
                    <div className="border-t border-border px-3 py-3 text-xs">
                        {local.panel === "alerts" && (
                            <div className="space-y-3">
                                <div className="space-y-2 rounded border border-primary/40 bg-base p-3">
                                    <div className="font-semibold">Sunucu alarmları</div>
                                    <p className="text-muted-foreground">Tarayıcı kapalıyken de izlenen kuralları alarm merkezinde oluşturun. Veri geldikçe veya mum kapanışında değerlendirmeyi seçebilirsiniz.</p>
                                    <Link href={`/alarms?symbol=${encodeURIComponent(symbol)}&market=${encodeURIComponent(marketType)}`} className="flex min-h-11 items-center justify-between rounded border border-border px-2 hover:bg-raised">
                                        <span>{symbol} için sunucu alarmı oluştur</span><ArrowUpRight className="h-4 w-4 shrink-0" />
                                    </Link>
                                    {local.activeList && <Link href={`/alarms?watchlist=${encodeURIComponent(local.activeList.id)}`} className="flex min-h-11 items-center justify-between rounded border border-border px-2 hover:bg-raised">
                                        <span>Bu listeyi sunucuya elle kopyala</span><ArrowUpRight className="h-4 w-4 shrink-0" />
                                    </Link>}
                                    <p className="text-[11px] text-muted-foreground">Semboller forma kopyalanır; kaydetmeden alarm başlamaz. Yönetici girişi gerekir.</p>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-muted-foreground">Eski yerel liste alarmları</span>
                                    <button onClick={actions.toggleListAlerts} className="min-h-11 rounded border border-border px-2" aria-pressed={Boolean(local.activeList?.alarmsEnabled)}>
                                        {local.activeList?.alarmsEnabled ? "Yerel açık" : "Yerel kapalı"}
                                    </button>
                                </div>
                                <p className="text-muted-foreground">Aşağıdaki eski kurallar yalnız yerel alarm sayfası açıkken kontrol edilir; sunucu alarmlarını etkilemez.</p>
                                <div className="text-muted-foreground">
                                    Listedeki semboller: {local.symbolCount} • Kurallar: {local.rules.length}
                                </div>

                                <div className="max-h-40 space-y-1 overflow-y-auto rounded border border-border/40 bg-base p-2">
                                    {local.rules.length === 0 && (
                                        <div className="text-muted-foreground">Bu liste icin alarm kurali yok.</div>
                                    )}
                                    {local.rules.map((rule) => {
                                        const timeframeLabel =
                                            ALARM_TIMEFRAME_OPTIONS.find((item) => item.value === rule.timeframe)?.label || rule.timeframe
                                        const indicatorLabel =
                                            ALARM_INDICATOR_OPTIONS.find((item) => item.value === rule.indicator)?.label || rule.indicator
                                        const thresholdText =
                                            rule.indicator === "rsi"
                                                ? `DIP<=${rule.thresholds.rsiDipThreshold} / TEPE>=${rule.thresholds.rsiTopThreshold}`
                                                : rule.indicator === "wr"
                                                    ? `DIP<=${rule.thresholds.wrDipThreshold} / TEPE>=${rule.thresholds.wrTopThreshold}`
                                                    : rule.indicator === "combo"
                                                        ? `DIP>=${rule.thresholds.comboDipThreshold} / TEPE>=${rule.thresholds.comboTopThreshold}`
                                                        : `DIP>=${rule.thresholds.hunterDipThreshold} / TEPE>=${rule.thresholds.hunterTopThreshold}`

                                        return (
                                            <div key={rule.id} className="rounded border border-border/50 px-2 py-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="truncate font-medium">{indicatorLabel} • {timeframeLabel}</div>
                                                    <div className="flex items-center gap-1">
                                                        <button
                                                            onClick={() => actions.toggleAlarmRule(rule.id)}
                                                            className={cn(
                                                                "rounded px-1.5 py-0.5 text-[10px]",
                                                                rule.enabled ? "bg-primary text-primary-foreground" : "bg-raised text-muted-foreground"
                                                            )}
                                                        >
                                                            {rule.enabled ? "Acik" : "Kapali"}
                                                        </button>
                                                        <IconButton
                                                            onClick={() => actions.removeAlarmRule(rule.id)}
                                                            className="text-muted-foreground hover:text-loss"
                                                            label="Alarm kuralını sil"
                                                        >
                                                            <X className="h-3.5 w-3.5" />
                                                        </IconButton>
                                                    </div>
                                                </div>
                                                <div className="mt-1 text-[10px] text-muted-foreground">{thresholdText}</div>
                                            </div>
                                        )
                                    })}
                                </div>

                                <Link href="/alarms/local" className="flex min-h-11 items-center justify-between rounded border border-border/50 px-2 py-1.5 text-muted-foreground hover:bg-raised">
                                    <span>Eski yerel alarm sayfasını aç</span>
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                </Link>
                            </div>
                        )}
                        {local.panel === "notes" && (
                            <div className="space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground">Liste notlari</span>
                                    <span className="text-[10px] text-muted-foreground/80">
                                        {(local.activeList?.notes || "").length} karakter
                                    </span>
                                </div>
                                <textarea
                                    value={local.activeList?.notes || ""}
                                    onChange={(e) => actions.updateNotes(e.target.value)}
                                    placeholder="Bu liste icin not girin..."
                                    className="h-24 w-full resize-none rounded border border-border bg-base px-2 py-1.5 text-xs outline-none focus:border-primary/60"
                                />
                                <div className="grid grid-cols-3 gap-1.5">
                                    <button
                                        onClick={actions.addNoteTimestamp}
                                        className="rounded border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-raised"
                                    >
                                        Zaman damgasi
                                    </button>
                                    <button
                                        onClick={actions.copyNotes}
                                        className="rounded border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-raised"
                                    >
                                        Kopyala
                                    </button>
                                    <button
                                        onClick={actions.clearNotes}
                                        className="rounded border border-loss/40 px-2 py-1 text-[11px] text-loss hover:bg-loss/10"
                                    >
                                        Temizle
                                    </button>
                                </div>
                            </div>
                        )}
                        {local.panel === "calendar" && (
                            <div className="space-y-2 text-muted-foreground">
                                <p>Planlanan seansları ve ekonomik duyuruları takvimden görüntüleyin.</p>
                                <Link href="/calendar" className="inline-flex min-h-11 items-center underline">Takvim sayfası</Link>
                            </div>
                        )}
                        {local.panel === "layout" && (
                            <div className="space-y-2 text-muted-foreground">
                                <div className="text-[11px]">Panel: Açık</div>
                                <div className="text-[11px]">Indikator sayisi: {layout.indicatorCount}</div>
                                <div className="text-[11px]">Overlay: {layout.overlayCount}</div>
                                <div className="text-[11px]">Alarm kurali: {local.rules.length}</div>

                                <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                        onClick={layout.hideDrawer}
                                        className="rounded border border-border px-2 py-1 text-[11px] hover:bg-raised"
                                    >
                                        Paneli gizle
                                    </button>
                                    <button
                                        onClick={layout.toggleFullscreen}
                                        className="rounded border border-border px-2 py-1 text-[11px] hover:bg-raised"
                                    >
                                        {layout.fullscreen ? "Kucult" : "Tam ekran"}
                                    </button>
                                    <button
                                        onClick={layout.openDrawing}
                                        className="rounded border border-border px-2 py-1 text-[11px] hover:bg-raised"
                                    >
                                        Çizimleri yönet
                                    </button>
                                    <button
                                        onClick={layout.hidePaneIndicators}
                                        className="rounded border border-border px-2 py-1 text-[11px] hover:bg-raised"
                                    >
                                        Alt panelleri gizle
                                    </button>
                                    <button
                                        onClick={layout.showAllIndicators}
                                        className="rounded border border-border px-2 py-1 text-[11px] hover:bg-raised"
                                    >
                                        Tum indikatorler
                                    </button>
                                    <button
                                        onClick={layout.resetIndicators}
                                        className="rounded border border-border px-2 py-1 text-[11px] hover:bg-raised"
                                    >
                                        Varsayilan layout
                                    </button>
                                </div>
                            </div>
                        )}
                        {local.panel === "help" && (
                            <div className="space-y-2 text-muted-foreground">
                                <div className="rounded border border-border/40 bg-base p-2 text-[11px]">
                                    <div>Notlar: Izleme listesine ozel not tutar, panoya kopyalar.</div>
                                    <div>Takvim: Seansları ve ekonomik duyuruları gösterir.</div>
                                    <div>Yerlesim: Panel ve grafik duzenini hizli sekilde degistirir.</div>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    <Link href="/alarms" className="rounded border border-border px-2 py-1 text-center text-[11px] hover:bg-raised">
                                        Alarm merkezi
                                    </Link>
                                    <Link href="/calendar" className="rounded border border-border px-2 py-1 text-center text-[11px] hover:bg-raised">
                                        Takvim sayfasi
                                    </Link>
                                    <Link href="/research" className="rounded border border-border px-2 py-1 text-center text-[11px] hover:bg-raised">
                                        Araştırma
                                    </Link>
                                    <Link href="/trades" className="rounded border border-border px-2 py-1 text-center text-[11px] hover:bg-raised">
                                        Islemler
                                    </Link>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="w-12 border-l border-border flex flex-col items-center gap-1 py-2">
                {WATCHLIST_UTILITY_ITEMS.map((panelItem) => {
                    const Icon = panelItem.icon
                    return (
                        <IconButton
                            key={panelItem.id}
                            onClick={() => actions.selectPanel(local.panel === panelItem.id ? null : panelItem.id)}
                            className={cn(
                                "flex h-9 w-9 items-center justify-center rounded-sm transition-colors",
                                local.panel === panelItem.id
                                    ? "bg-raised text-primary"
                                    : "text-muted-foreground hover:bg-raised hover:text-foreground"
                            )}
                            label={panelItem.label}
                        >
                            <Icon className="h-4 w-4" />
                        </IconButton>
                    )
                })}
            </div>
        </div>
    )
}
