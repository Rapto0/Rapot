"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { fetchServerWatchlists } from "@/lib/api/advanced-alarms-api"
import { useBinanceTickerFeed } from "@/lib/hooks/use-binance-ticker"
import { useMarketSnapshot } from "@/lib/hooks/use-market-snapshot"
import { useSession } from "@/lib/hooks/use-session"
import { serverWatchlistHref, serverWatchlistPage } from "@/lib/server-watchlists"
import { cn } from "@/lib/utils"

const numberLabel = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString("tr-TR", { maximumFractionDigits: 5 }) : "—"

export function ServerWatchlistPanel({
    symbol,
    market,
    onSelect,
    delayedBistEnabled = false,
}: {
    symbol: string
    market: "BIST" | "Kripto"
    onSelect: (symbol: string, market: "BIST" | "Kripto") => void
    delayedBistEnabled?: boolean
}) {
    const session = useSession()
    const allowed = Boolean(session?.user.is_admin && !session.user.disabled)
    const identity = [session?.user.username, session?.expiresAt]
    const [selectedId, setSelectedId] = useState("")
    const [page, setPage] = useState(0)
    const [now, setNow] = useState(() => Date.now())
    const lists = useQuery({ queryKey: ["advanced-alarm-watchlists", ...identity],
        queryFn: ({ signal }) => fetchServerWatchlists(signal), enabled: allowed,
        refetchInterval: 30_000, staleTime: 10_000, retry: false })
    useEffect(() => {
        setSelectedId(new URLSearchParams(window.location.search).get("serverList") ?? "")
    }, [])
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 10_000)
        return () => window.clearInterval(timer)
    }, [])
    const selected = selectedId ? lists.data?.watchlists.find(list => list.id === selectedId) : lists.data?.watchlists[0]
    const visible = useMemo(() => serverWatchlistPage(selected?.symbols ?? [], page), [selected, page])
    const bist = useMarketSnapshot(
        allowed ? visible.bist : [],
        delayedBistEnabled ? 60_000 : undefined,
        { source: delayedBistEnabled ? "legacy" : "default" }
    )
    const crypto = useBinanceTickerFeed(visible.crypto, { paused: !allowed, flushIntervalMs: 500 })

    if (!allowed) return <div className="p-4 text-sm"><p>Sunucu listeleri için yönetici girişi gerekir.</p><Link href="/login?next=%2Fchart" className="mt-3 inline-flex min-h-10 items-center rounded-sm border border-brand/50 bg-brand/15 px-3 text-xs font-semibold text-foreground">Giriş yap</Link></div>
    return <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Sunucu izleme listesi">
        <div className="space-y-3 border-b border-border p-3">
            <label className="block space-y-1 text-xs"><span className="label-uppercase block text-[10px]">Sunucudaki liste</span>
                <select aria-label="Sunucu listesi seç" value={selected?.id ?? ""} onChange={e => { setSelectedId(e.target.value); setPage(0) }} className="min-h-10 w-full min-w-0 rounded-sm border border-border bg-base px-2.5 text-xs font-medium text-foreground focus-visible:border-brand focus-visible:outline-none">
                    <option value="" disabled>{lists.isLoading ? "Listeler yükleniyor…" : "Liste seç"}</option>
                    {lists.data?.watchlists.map(list => <option key={list.id} value={list.id}>{list.name} ({list.symbols.length})</option>)}
                </select>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <Link className="inline-flex min-h-8 items-center font-medium text-brand underline underline-offset-4" href="/alarms?manage=watchlists#watchlists">Liste oluştur / yönet</Link>
                <button type="button" className="inline-flex min-h-8 items-center rounded-sm border border-border bg-base px-2.5 text-xs text-muted-foreground transition-colors hover:bg-raised hover:text-foreground" onClick={() => { void lists.refetch(); if (visible.bist.length) void bist.refetch(); crypto.reconnect() }}>Yenile</button>
            </div>
            {lists.isError && <p role="alert" className="text-xs text-warning">Listeler yenilenemedi. Görünen son kayıtlar güncel olmayabilir.</p>}
            {!lists.isLoading && !lists.isError && !selected && <p role="status" className="text-xs text-muted-foreground">{selectedId ? "Seçilen liste bulunamadı. Başka bir liste seçin." : "Henüz sunucu listesi yok. BIST hisseleri ve Binance USDT çiftlerini aynı listeye ekleyebilirsiniz."}</p>}
            {selected && <>
                <p className="text-xs text-muted-foreground">{selected.symbols.length} sembol · üyeler sunucuda saklanır</p>
                <div className="flex flex-wrap gap-1.5">
                    <Link href={serverWatchlistHref(selected.id)} className="inline-flex min-h-9 items-center rounded-sm border border-brand/45 bg-brand/12 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-brand/20">Bu listeye alarm ekle</Link>
                    <Link href={serverWatchlistHref(selected.id, "detail")} className="inline-flex min-h-9 items-center rounded-sm border border-border bg-base px-2.5 text-xs text-muted-foreground transition-colors hover:bg-raised hover:text-foreground">Liste ve alarmları</Link>
                </div>
            </>}
        </div>
        {selected && <>
            <div className="grid grid-cols-[1.2fr_1fr_0.8fr] gap-2 border-b border-border bg-raised/50 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"><span>Sembol</span><span className="text-right">Son fiyat</span><span className="text-right">Değişim</span></div>
            <div className="max-h-[32rem] min-h-0 flex-1 overflow-y-auto">
                {!visible.rows.length && <p className="p-4 text-xs text-muted-foreground">Liste boş. Üye eklemek için listeyi yönetin.</p>}
                {visible.rows.map(row => {
                    const quote = bist.data?.[`${row.symbol}.IS`]
                    const tick = crypto.prices[row.symbol]
                    const isBist = row.market_type === "BIST"
                    const price = isBist ? quote?.value : tick?.price
                    const change = isBist ? quote?.change : tick?.change
                    const received = crypto.receivedAtBySymbol[row.symbol]
                    const sourceTime = crypto.sourceTimeBySymbol?.[row.symbol]
                    const stale = isBist ? bist.isError || bist.isPaused || (quote?.state != null && quote.state !== "ok") || (bist.dataUpdatedAt > 0 && now - bist.dataUpdatedAt > 30_000)
                        : crypto.status !== "connected" || !crypto.liveBySymbol?.[row.symbol] || !received || now - received > 60_000
                    const description = isBist
                        ? delayedBistEnabled ? "Gecikmeli günlük veri" : quote?.message || "BIST veri kaynağı yok"
                        : stale ? "Binance · güncel veri bekleniyor" : "Binance · USDT"
                    const dataTime = isBist ? quote?.provider_time : sourceTime && new Date(sourceTime).toISOString()
                    const active = symbol === row.symbol && market === row.market_type
                    return <button type="button" key={`${row.market_type}:${row.symbol}`} onClick={() => onSelect(row.symbol, row.market_type)} aria-pressed={active}
                        title={`${row.symbol} · ${description}${dataTime ? ` · ${dataTime}` : ""}`}
                        className={cn("grid min-h-14 w-full grid-cols-[1.2fr_1fr_0.8fr] items-center gap-2 border-b border-border/50 px-3 py-2 text-left transition-colors hover:bg-raised/70", active && "border-l-2 border-l-brand bg-raised")}>
                        <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-semibold text-foreground">{row.symbol}</span>
                                <span className={cn("rounded-sm px-1 py-0.2 text-[9px] font-semibold uppercase", isBist ? "bg-amber-500/15 text-amber-300" : "bg-cyan-500/15 text-cyan-300")}>{row.market_type}</span>
                            </span>
                            <span className="block truncate text-[10px] text-muted-foreground">{description}</span>
                            {stale && price != null && <span className="block text-[10px] text-warning">{delayedBistEnabled && isBist ? "Gecikmeli özet" : "Son kayıt · güncel olmayabilir"}</span>}
                        </span>
                        <span className="min-w-0 break-all text-right font-mono text-xs tabular-nums">{numberLabel(price)}</span>
                        <span className={cn("text-right font-mono text-xs tabular-nums", change == null || !Number.isFinite(change) ? "text-muted-foreground" : change >= 0 ? "text-profit" : "text-loss")}>{numberLabel(change)}{change != null && Number.isFinite(change) ? "%" : ""}</span>
                    </button>
                })}
            </div>
            {visible.pages > 1 && <nav aria-label="Liste sayfaları" className="flex items-center justify-between gap-2 border-t border-border p-2 text-xs"><button className="min-h-9 rounded-sm border border-border bg-base px-2.5 disabled:opacity-40" disabled={visible.page === 0} onClick={() => setPage(visible.page - 1)}>Önceki</button><span className="mono-numbers">{visible.page + 1} / {visible.pages}</span><button className="min-h-9 rounded-sm border border-border bg-base px-2.5 disabled:opacity-40" disabled={visible.page + 1 >= visible.pages} onClick={() => setPage(visible.page + 1)}>Sonraki</button></nav>}
        </>}
        <p className="border-t border-border p-3 text-[11px] leading-relaxed text-muted-foreground">Sayfada en fazla 50 sembolün fiyatı izlenir. Kaydettiğiniz etkin liste alarmları, tarayıcı kapalıyken de listenin tüm üyelerini sunucunun veri ve kapasite sınırları içinde kontrol eder.</p>
        <Link href="/alarms?manage=watchlists#watchlists" className="px-3 pb-3 text-xs font-medium text-brand underline underline-offset-4">Eski tarayıcı listesini elle kopyala</Link>
    </section>
}
