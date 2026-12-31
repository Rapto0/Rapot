"use client"

import { marketDataLabel, marketTime } from "@/lib/market-data-label"
import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { BellPlus, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, Ellipsis, FolderPlus, HardDrive, ListChecks, Pencil, Plus, RefreshCw, Search, Upload, X } from "lucide-react"
import { fetchServerWatchlists, type AlarmSymbol, type ServerWatchlist } from "@/lib/api/advanced-alarms-api"
import { useBinanceTickerFeed } from "@/lib/hooks/use-binance-ticker"
import { useMarketSnapshot } from "@/lib/hooks/use-market-snapshot"
import { useSession } from "@/lib/hooks/use-session"
import { absoluteChange, builtinLists, isBuiltin, memberId, memberSearch, serverWatchlistHref, serverWatchlistPage } from "@/lib/server-watchlists"
import { cn } from "@/lib/utils"
import { WatchlistEditor, type ListDraft } from "./watchlist-editor"

const icon = "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-raised hover:text-foreground focus-visible:ring-1 focus-visible:ring-brand"
const item = "flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1 text-left text-[13px] hover:bg-raised [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
const grid = "grid grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)_minmax(0,.82fr)_minmax(0,.9fr)] items-center gap-1 px-2.5"
const colors = ["bg-indigo-500/20 text-indigo-300", "bg-emerald-500/20 text-emerald-300", "bg-rose-500/20 text-rose-300", "bg-sky-500/20 text-sky-300", "bg-amber-500/20 text-amber-300", "bg-purple-500/20 text-purple-300"]
const formatters = Array.from({ length: 11 }, (_, digits) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits }))
function numberLabel(value?: number | null, signed = false, pct = false) {
    if (value == null || !Number.isFinite(value)) return "—"
    const size = Math.abs(value)
    const digits = pct || !size ? 2 : size >= 10000 ? 2 : Math.max(2, Math.min(10, 2 - Math.floor(Math.log10(size))))
    const out = formatters[digits].format(Number(value.toFixed(Math.min(12,digits + 2))))
    return (signed && value > 0 && out !== "0,00" ? "+" : "") + out + (pct ? "%" : "")
}
const color = (v?: number | null) => v == null || !Number.isFinite(v) || v === 0 ? "text-muted-foreground" : v > 0 ? "text-profit" : "text-loss"

function exportList(name: string, symbols: AlarmSymbol[]) {
    const url = URL.createObjectURL(new Blob([JSON.stringify({version: 1, name, symbols}, null, 2)], {type:"application/json"}))
    const link = document.createElement("a")
    link.href = url
    link.download = name.replace(/[^a-z0-9_-]+/gi, "-") + ".json"
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ServerWatchlistPanel({symbol, market, onSelect, onLocal, catalogs, delayedBistEnabled = false}: {
    symbol: string
    market: "BIST" | "Kripto"
    onSelect: (symbol: string, market: "BIST" | "Kripto") => void
    onLocal: () => void
    catalogs: { bist: readonly string[]; crypto: readonly string[] }
    delayedBistEnabled?: boolean
}) {
    const session = useSession()
    const allowed = Boolean(session?.user.is_admin && !session.user.disabled)
    const identity = [session?.user.username, session?.expiresAt]
    const storageKey = "rapot:watchlist:selection:" + session?.user.username
    const client = useQueryClient()
    const [selectedId, setSelectedId] = useState("")
    const [page, setPage] = useState(0)
    const [now, setNow] = useState(() => Date.now())
    const [popup, setPopup] = useState<"lists" | "actions" | null>(null)
    const [search, setSearch] = useState<string | null>(null)
    const [draft, setDraft] = useState<ListDraft | null>(null)
    const [ascending, setAscending] = useState<boolean | null>(null)
    const [notice, setNotice] = useState("")
    const head = useRef<HTMLDivElement>(null)
    const lists = useQuery({ queryKey: ["advanced-alarm-watchlists", ...identity],
        queryFn: ({ signal }) => fetchServerWatchlists(signal), enabled: allowed,
        refetchInterval: 30_000, staleTime: 10_000, retry: false })
    useEffect(() => {
        if (!allowed) return
        const target = new URLSearchParams(window.location.search).get("serverList")
        try { setSelectedId(target || window.localStorage.getItem(storageKey) || "") }
        catch { setSelectedId(target || "") }
    }, [allowed, storageKey])
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 10_000)
        return () => window.clearInterval(timer)
    }, [])
    useEffect(() => {
        if (!notice) return
        const id = window.setTimeout(() => setNotice(""), 3200)
        return () => window.clearTimeout(id)
    }, [notice])
    useEffect(() => {
        if (!popup) return
        const outside = (e: PointerEvent) => { if (!head.current?.contains(e.target as Node)) setPopup(null) }
        const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setPopup(null) } }
        document.addEventListener("pointerdown", outside)
        document.addEventListener("keydown", escape, true)
        return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true) }
    }, [popup])
    const catalog = useMemo<AlarmSymbol[]>(() => [
        ...catalogs.bist.map(symbol => ({ symbol, market_type: "BIST" as const })),
        ...catalogs.crypto.filter(symbol => /^[A-Z0-9]{1,20}USDT$/.test(symbol)).map(symbol => ({ symbol, market_type: "Kripto" as const })),
    ], [catalogs.bist, catalogs.crypto])
    const personal = lists.data?.watchlists ?? []
    const saved = personal.find(list => list.id === selectedId)
    const missing = !!selectedId && !saved && !isBuiltin(selectedId) && !!lists.data
    const selected = saved ?? (!isBuiltin(selectedId) ? personal[0] : undefined)
    const currentId = selected?.id ?? (isBuiltin(selectedId) ? selectedId : "@bist")
    const name = selected?.name ?? (currentId === "@crypto" ? builtinLists["@crypto"] : builtinLists["@bist"])
    const rows = useMemo(() => selected?.symbols ?? catalog.filter(row => row.market_type === (currentId === "@crypto" ? "Kripto" : "BIST")), [selected, catalog, currentId])
    const filtered = useMemo(() => {
        const matches = memberSearch(rows, search || "")
        return ascending === null ? matches : [...matches].sort((a,b) => (ascending ? 1 : -1) * a.symbol.localeCompare(b.symbol,"en"))
    }, [rows, search, ascending])
    const visible = useMemo(() => serverWatchlistPage(filtered, page), [filtered, page])
    const bist = useMarketSnapshot(allowed ? visible.bist : [], delayedBistEnabled ? 60_000 : undefined,
        { source: delayedBistEnabled ? "legacy" : "default" })
    const crypto = useBinanceTickerFeed(visible.crypto, { paused: !allowed, flushIntervalMs: 500 })
    function choose(id: string) {
        setSelectedId(id); setPage(0); setSearch(null); setAscending(null); setPopup(null)
        try { window.localStorage.setItem(storageKey, id) } catch { /* session-only selection */ }
        const loc = new URL(window.location.href)
        if (loc.searchParams.has("serverList")) {
            loc.searchParams.delete("serverList")
            window.history.replaceState(window.history.state, "", loc)
        }
    }
    function open(mode: ListDraft["mode"]) {
        setPopup(null)
        const update = mode === "edit" || mode === "rename"
        if (update && !selected) return
        const copy = mode === "copy"
        setDraft({mode, name: copy ? (name.slice(0,70) + " kopyası") : update ? name : "",
            symbols: copy || update ? rows : mode === "create" ? [{symbol, market_type:market}] : [],
            ...(update && selected ? {id:selected.id, revision:selected.revision} : {})})
    }
    function savedList(list: ServerWatchlist) {
        setDraft(null)
        client.setQueryData<{watchlists:ServerWatchlist[]}>(["advanced-alarm-watchlists", ...identity], prev =>
            ({watchlists:[list, ...(prev?.watchlists ?? []).filter(entry => entry.id !== list.id)]}))
        void client.invalidateQueries({queryKey:["advanced-alarm-watchlists"]})
        void client.invalidateQueries({queryKey:["rsi-tracker-watchlists"]})
        choose(list.id)
        setNotice("Liste kaydedildi.")
    }
    if (!allowed) return <div className="p-4 text-sm"><p>İzleme listeleri için yönetici girişi gerekir.</p><Link href="/login?next=%2Fchart" className="mt-3 inline-flex min-h-10 items-center rounded border border-border px-3 text-xs">Giriş yap</Link></div>

    const quotes = visible.bist.map(s => bist.data?.[s]).filter(q => !!q?.message)
    const latest = quotes.find(q => q?.source === "bist_delayed") ?? quotes.find(q => q?.message?.startsWith("Gün sonu")) ?? quotes[0]
    const refreshFailed = !!visible.bist.length && (bist.isError || bist.isPaused)
    const choices = [...personal.map(list => ({id:list.id, name:list.name, count:list.symbols.length})),
        ...Object.entries(builtinLists).map(([id,label]) => ({id,name:label,count:id === "@bist" ? catalogs.bist.length : catalog.length - catalogs.bist.length}))]

    return <section className="relative flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Sunucu izleme listesi">
        <div ref={head} className="flex min-h-12 shrink-0 items-center gap-0.5 border-b border-border px-2">
            <button type="button" title="Liste seç" aria-expanded={popup === "lists"} onClick={() => setPopup(popup === "lists" ? null : "lists")}
                className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-2 text-left text-sm font-semibold hover:bg-raised">
                <span className="truncate">{name}</span><ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
            <button type="button" className={icon} aria-label={selected ? "Sembol ekle veya çıkar" : "Yeni liste oluştur"} title={selected ? "Sembol ekle veya çıkar" : "Yeni liste oluştur"} onClick={() => open(selected ? "edit" : "create")}><Plus className="size-5" /></button>
            <button type="button" className={icon} aria-label="Listede ara" title="Listede ara" aria-pressed={search !== null} onClick={() => {setPopup(null);setSearch(search === null ? "" : null); setPage(0)}}><Search className="size-4" /></button>
            <button type="button" className={icon} aria-label="Liste işlemleri" title="Liste işlemleri" aria-expanded={popup === "actions"} onClick={() => setPopup(popup === "actions" ? null : "actions")}><Ellipsis className="size-5" /></button>
            {popup && <div className="absolute inset-x-2 top-11 z-30 max-h-[calc(100%-3rem)] overflow-auto rounded-lg border border-white/15 bg-surface p-1.5 shadow-xl shadow-black/50">
                {popup === "lists" ? <>
                    <button type="button" className={item} onClick={() => open("create")}><FolderPlus />Yeni liste oluştur</button>
                    <div className="my-1 border-t border-border" />
                    {choices.map(entry => <button type="button" key={entry.id} className={cn(item,entry.id === currentId && "bg-brand/15")} aria-pressed={entry.id === currentId} onClick={() => choose(entry.id)}>
                        {entry.id === currentId ? <Check /> : <span className="size-4 shrink-0" />}
                        <span className="truncate">{entry.name}</span><span className="ml-auto text-xs tabular-nums text-muted-foreground">{entry.count}</span>
                    </button>)}
                </> : <>
                    {selected && <Link className={item} href={serverWatchlistHref(selected.id)}><BellPlus />Listeye alarm ekle</Link>}
                    <button type="button" className={item} onClick={() => open("create")}><FolderPlus />Yeni liste oluştur</button>
                    {selected && <button type="button" className={item} onClick={() => open("rename")}><Pencil />Yeniden adlandır</button>}
                    <button type="button" className={item} onClick={() => open("copy")}><Copy />Kopyasını oluştur</button>
                    <Link className={item} href={selected ? serverWatchlistHref(selected.id, "detail") : "/alarms?manage=watchlists#watchlists"}><ListChecks />Listeleri ve alarmları yönet</Link>
                    <div className="my-1 border-t border-border" />
                    <button type="button" className={item} onClick={() => open("import")}><Upload />JSON içe aktar</button>
                    <button type="button" className={item} disabled={!rows.length} onClick={() => {exportList(name,rows);setPopup(null)}}><Download />JSON indir</button>
                    <button type="button" className={item} onClick={onLocal}><HardDrive />Bu cihazdaki listeler</button>
                    <button type="button" className={item} onClick={() => { setPopup(null); void lists.refetch(); if (visible.bist.length) void bist.refetch(); if (visible.crypto.length) crypto.reconnect() }}><RefreshCw />Yenile</button>
                </>}
            </div>}
        </div>
        {search !== null && <div className="flex items-center gap-1 border-b border-border px-2 py-1">
            <input type="search" aria-label="Listede sembol ara" autoFocus value={search} placeholder="Tüm listede ara" className="h-8 min-w-0 flex-1 bg-transparent px-1.5 text-xs" onChange={e => {setSearch(e.target.value);setPage(0)}}
                onKeyDown={e => { e.stopPropagation(); if(e.key==="Escape"){setSearch(null);setPage(0)} }} />
            <button className={icon} aria-label="Aramayı kapat" onClick={() => {setSearch(null);setPage(0)}}><X className="size-4"/></button>
        </div>}
        {(lists.isError || missing || refreshFailed || notice) && <div role="status" className="border-b border-border px-3 py-1.5 text-xs text-warning">
            {lists.isError ? "Listeler yenilenemedi." : missing ? "Seçilen liste bulunamadı. Diğer listeden devam ediliyor." : refreshFailed ? "Son kayıt · güncel olmayabilir" : notice}
        </div>}
        <div className={cn(grid,"h-8 shrink-0 border-b border-border text-right text-[11px] font-medium text-muted-foreground")}>
            <button className="text-left hover:text-foreground" title="Tüm listeyi sembole göre sırala" onClick={() => {setPage(0);setAscending(ascending === null ? true : ascending ? false : null)}}>Sembol {ascending === null ? "" : ascending ? "↑" : "↓"}</button>
            <span>Son</span><span title="Fiyat değişimi">Değ.</span><span title="Yüzde değişim">Değ.%</span>
        </div>
        <div key={currentId + ":" + visible.page + ":" + search + ":" + ascending} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {!visible.rows.length && <p className="p-4 text-xs text-muted-foreground">{lists.isLoading ? "Yükleniyor…" : search ? "Bu listede eşleşme yok." : selected ? "Liste boş. + ile sembol ekleyin." : "Katalog bekleniyor."}</p>}
            {visible.rows.map(row => {
                const isBist = row.market_type === "BIST"
                const q = bist.data?.[row.symbol+".IS"]
                const tick = crypto.prices[row.symbol]
                const price = isBist ? q?.value : tick?.price
                const pct = isBist ? q?.change : tick?.change
                const diff = isBist ? absoluteChange(price,pct) : tick?.priceChange ?? absoluteChange(price,pct)
                const received = crypto.receivedAtBySymbol[row.symbol]
                const sourceTime = crypto.sourceTimeBySymbol?.[row.symbol]
                const stamp = marketTime(isBist ? q?.provider_time ?? q?.candle_end : sourceTime)
                const stale = isBist ? refreshFailed || !q?.source || !stamp || q?.message !== latest?.message || !q?.message || q.message.startsWith("Eski") || (q.state !== "ok" && !["bist_archive","bist_delayed"].includes(q.source))
                    : crypto.status !== "connected" || !crypto.liveBySymbol?.[row.symbol] || !received || !sourceTime || now - received >= 60_000 || now - sourceTime >= 60_000
                const label = isBist ? q?.message || "Veri bekleniyor" : stale ? "Binance · Son kayıt" : "Binance · USDT"
                const active = symbol === row.symbol && market === row.market_type
                const hue = (row.symbol.charCodeAt(0) + row.symbol.charCodeAt(row.symbol.length-1)) % colors.length
                const code = isBist ? row.symbol : row.symbol.replace(/USDT$/, "")
                const detail = isBist ? marketDataLabel(q ?? {}, q?.forming != null)
                    : [stamp, received && "Alım " + marketTime(received)].filter(Boolean).join(" · ")
                const title = [row.symbol, row.market_type, row.symbol === "DMLKT" && "Gayrimenkul sertifikası", label, detail, numberLabel(price), numberLabel(diff,true), numberLabel(pct,true,true)].filter(v => v !== false && v != null).join(" · ")
                return <button type="button" key={memberId(row)} onClick={() => onSelect(row.symbol,row.market_type)} aria-pressed={active} title={title}
                    className={cn(grid,"min-h-[47px] w-full border-b border-border/70 py-1 text-right text-[12px] font-medium tabular-nums hover:bg-raised 2xl:text-[13px]",active && "bg-brand/15 shadow-[inset_2px_0_0_var(--brand)]")}>
                    <span className="flex min-w-0 items-center gap-1.5 text-left">
                        <span className={cn("relative grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",colors[hue])} aria-hidden>{code.slice(0,1)}
                            {stale && <span className="absolute -right-0.5 top-0 size-1.5 rounded-full bg-amber-400" />}</span>
                        <span className="truncate font-semibold">{isBist ? code : <>{code}<span className="text-[9px] text-muted-foreground">USDT</span></>}</span>
                    </span>
                    <span className="truncate">{numberLabel(price)}</span>
                    <span className={cn("truncate",color(diff))}>{numberLabel(diff,true)}</span>
                    <span className={cn("truncate",color(pct))}>{numberLabel(pct,true,true)}</span>
                    <span className={cn("col-span-full truncate text-left text-[10px]", stale ? "text-warning" : "text-muted-foreground")}>
                        {isBist ? "Günlük" : "24 saat"} · {stamp ?? "Veri zamanı bilinmiyor"}
                        {isBist && q?.forming != null && (q.forming ? " · Oluşan" : " · Kapalı")}
                    </span>
                </button>
            })}
        </div>
        <footer className="flex min-h-10 shrink-0 items-center gap-1 border-t border-border px-2 text-[11px] text-muted-foreground">
            <div className="min-w-0 flex-1 truncate" title="Sarı nokta farklı tarihli veya bekleyen veriyi gösterir. Ayrıntı için satırın üzerine gelin.">
                {visible.bist.length ? (delayedBistEnabled ? "Gecikmeli özet" : latest?.message ?? "BIST · Bekleniyor") : visible.crypto.length ? "Binance · 24 saat" : name}
            </div>
            <span className="tabular-nums">{filtered.length}</span>
            {visible.pages > 1 && <nav aria-label="Liste sayfaları" className="flex items-center">
                <button className={cn(icon,"disabled:opacity-30")} disabled={!visible.page} onClick={() => setPage(visible.page - 1)}><ChevronLeft className="size-4" /><span className="sr-only">Önceki</span></button>
                <span className="tabular-nums">{visible.page + 1}/{visible.pages}</span>
                <button className={cn(icon,"disabled:opacity-30")} disabled={visible.page + 1 >= visible.pages} onClick={() => setPage(visible.page + 1)}><ChevronRight className="size-4" /><span className="sr-only">Sonraki</span></button>
            </nav>}
        </footer>
        {draft && <WatchlistEditor draft={draft} catalog={catalog} onClose={() => setDraft(null)} onSave={savedList} />}
    </section>
}
