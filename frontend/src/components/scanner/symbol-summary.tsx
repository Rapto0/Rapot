"use client"

import Link from "next/link"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { fetchServerWatchlists, saveServerWatchlist } from "@/lib/api/advanced-alarms-api"
import { fetchCandles } from "@/lib/api/market-api"
import { fetchRsiSnapshot } from "@/lib/api/ops-api"
import type { Candle } from "@/lib/api/types"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import { usePriceTitle } from "@/lib/hooks/use-price-title"
import {
    ALL_RSI_COLUMNS, RSI_TIMEFRAMES, rsiDisplayStatus, rsiDisplayValue, rsiSourceTime,
    trackerAlarmHref, trackerChartHref, trackerNumber, trackerQuoteFresh, type TrackerMarket,
} from "@/lib/rsi-tracker"

export function FlashPrice({ price, children }: { price?: number | null; children: ReactNode }) {
    const node = useRef<HTMLSpanElement>(null)
    const previous = useRef(price)
    useEffect(() => {
        const last = previous.current
        previous.current = price
        if (price == null || last == null || price === last || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        const motion = node.current?.animate?.([
            { backgroundColor: price > last ? "#10b98155" : "#f43f5e55" },
            { backgroundColor: "transparent" },
        ], { duration: 650, easing: "ease-out" })
        return () => motion?.cancel()
    }, [price])
    return <span ref={node} className="block rounded-sm font-mono text-sm tabular-nums">{children}</span>
}

export function MiniCandles({ candles }: { candles: Candle[] }) {
    if (!candles.length) return <p className="p-4 text-muted-foreground">Günlük mum kaydı yok.</p>
    const high = Math.max(...candles.map(c => c.high)), low = Math.min(...candles.map(c => c.low))
    const y = (price: number) => high === low ? 74 : 10 + 128 * (high - price) / (high - low)
    const step = 290 / candles.length
    return <svg role="img" aria-label={candles.length + " günlük mum"} className="w-full" viewBox="0 0 365 148">
        {[high,(high + low) / 2,low].map((level, index) => <g key={index}>
            <path d={"M0 " + (10 + index * 64) + "h295"} stroke="currentColor" opacity=".12"/>
            <text x="363" y={13 + index * 64} textAnchor="end" fontSize="10" fill="currentColor">{trackerNumber(level)}</text>
        </g>)}
        {candles.map((c, i) => {
            const x = (i + .5) * step, width = Math.min(8, step * .72)
            return <g key={c.time} className={c.close >= c.open ? "text-profit" : "text-loss"}>
                <title>{c.time.slice(0,10)} · A {trackerNumber(c.open)} · Y {trackerNumber(c.high)} · D {trackerNumber(c.low)} · K {trackerNumber(c.close)}</title>
                <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke="currentColor" />
                <rect x={x-width/2} y={y(Math.max(c.open,c.close))} width={width} height={Math.max(1,Math.abs(y(c.open)-y(c.close)))} fill="currentColor" />
            </g>
        })}
    </svg>
}

const action = "inline-flex min-h-10 items-center justify-center rounded border border-border bg-raised px-3 hover:border-brand disabled:opacity-60"
// One additional server view per browser document, reused across every summary.
let summaryView = ""

export function SymbolSummary({ symbol, market, onDismiss, mode }: { symbol: string; market: TrackerMarket; onDismiss: () => void; mode?: "closed" | "developing" }) {
    const dialog = useRef<HTMLDialogElement>(null)
    const { allowed, sessionKey } = usePrivateMarket()
    const client = useQueryClient()
    const [listId, setListId] = useState("")
    const supported = /^[A-Z0-9]+$/.test(symbol)
    useEffect(() => {
        const panel = dialog.current
        if (allowed) panel?.showModal()
        return () => panel?.close()
    }, [allowed])
    const chart = useQuery({
        queryKey: ["scanner-mini", sessionKey, market, symbol],
        queryFn: ({signal}) => fetchCandles(symbol, market, "1d", 50, {signal}),
        enabled: allowed && supported, retry: false, staleTime: 30_000, refetchInterval: 60_000,
    })
    const snapshot = useQuery({
        queryKey: ["scanner-summary", sessionKey, market, symbol, mode],
        queryFn: ({signal}) => fetchRsiSnapshot(summaryView ||= window.crypto.randomUUID(), market, [symbol], [...ALL_RSI_COLUMNS], signal, undefined, mode),
        enabled: allowed, retry: false, refetchInterval: market === "Kripto" ? 15_000 : 60_000,
    })
    const lists = useQuery({
        queryKey: ["rsi-tracker-watchlists", sessionKey], queryFn: ({signal}) => fetchServerWatchlists(signal),
        enabled: allowed && supported, retry: false,
    })
    const available = lists.data?.watchlists ?? []
    const list = listId ? available.find(l => l.id === listId) : available[0]
    const included = list?.symbols.some(item => item.symbol === symbol && item.market_type === market)
    const add = useMutation({
        mutationFn: async () => {
            if (!allowed || !supported || !list || included) throw new Error("Liste kullanılamıyor.")
            return saveServerWatchlist({ name: list.name, revision: list.revision, symbols: [...list.symbols, {symbol, market_type: market}] }, list.id)
        },
        onSuccess: async () => {
            await Promise.all(["advanced-alarm-watchlists", "rsi-tracker-watchlists"].map(key => client.invalidateQueries({queryKey:[key]})))
        },
        onError: () => { void lists.refetch() },
        retry: false,
    })
    const row = snapshot.data?.rows[symbol]
    const price = row?.price ?? row?.last_price?.value
    const time = row?.source_time ?? row?.last_price?.source_time
    const candles = chart.data?.candles ?? []
    usePriceTitle(allowed ? symbol : null, price, row?.change_pct)
    if (!allowed) return null
    return <dialog ref={dialog} onCancel={onDismiss} aria-labelledby="scanner-summary-heading"
        onClick={e => { if (e.target === e.currentTarget) onDismiss() }}
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-md overflow-y-auto border-l border-border bg-surface p-0 text-xs text-foreground shadow-xl backdrop:bg-black/50">
        <div className="min-h-full space-y-5 p-4">
            <div className="flex items-start justify-between">
                <div>
                    <p className="text-muted-foreground">{market} · Sembol özeti</p>
                    <h2 id="scanner-summary-heading" className="mt-1 text-xl font-bold">{symbol} · {trackerNumber(price)} {market === "BIST" ? "TRY" : "USDT"}</h2>
                    {time && <p className="mt-1 text-muted-foreground">{market === "BIST" ? row?.last_price?.source === "bist_delayed" ? "Gecikmeli" : "Kapanış" : "Son kayıt"} · {rsiSourceTime(time)} TSİ</p>}
                </div>
                <button type="button" className={action} onClick={onDismiss}>Kapat</button>
            </div>
            {supported && <section aria-label="Günlük mum grafiği" className="rounded border border-border bg-base p-3">
                <div className="flex justify-between"><strong>1G</strong><span className="text-muted-foreground">{candles[0]?.time.slice(0,10)} · {candles.at(-1)?.time.slice(0,10)} {chart.data?.forming && "· Açık mum"}</span></div>
                {chart.data && <p className="text-muted-foreground">{[chart.data.source ?? "Kaynak bilinmiyor", chart.data.data_version && `sürüm ${chart.data.data_version}`, chart.data.candle_end && `mum sonu ${chart.data.candle_end}`].filter(Boolean).join(" · ")}</p>}
                {chart.isPending ? <p className="py-6">Mumlar yükleniyor…</p> : chart.isError ? <p className="py-4">Grafik alınamadı.</p> : <MiniCandles candles={candles}/>}
            </section>}
            <section>
                <h3 className="mb-2 font-semibold">RSI (14) · 16 zaman dilimi</h3>
                {snapshot.data?.observed_at && <p className="mb-2 text-muted-foreground">Özet kesiti {rsiSourceTime(snapshot.data.observed_at)} TSİ</p>}
                {snapshot.isError && <p role="alert" className="text-loss">RSI yenilenemedi.</p>}
                <dl className="grid grid-cols-2 gap-1.5">
                    {RSI_TIMEFRAMES.map(item => {
                        const cell = row?.cells[item.id], value = rsiDisplayValue(cell)
                        const stamp = cell?.last?.bar_end ?? cell?.last?.bar_time ?? cell?.bar_time
                        const status = rsiDisplayStatus(cell, snapshot.isError || !trackerQuoteFresh(row?.source_time, snapshot.data?.observed_at ?? 0))
                        const point = cell?.last ?? cell
                        return <div key={item.id} className="grid grid-cols-2 rounded bg-raised px-2.5 py-1.5" title={[point?.source ?? cell?.closed_source ?? snapshot.data?.source, stamp && `${rsiSourceTime(stamp)} TSİ`, point?.warmup_bars && `${point.warmup_bars} mum`].filter(Boolean).join(" · ")}>
                            <dt>{item.label}</dt>
                            <dd className={"text-right font-mono " + (value == null ? "text-muted-foreground" : value <= 30 ? "text-profit" : value >= 70 ? "text-loss" : "")}>{value?.toFixed(2).replace(".",",") ?? "—"}</dd>
                            <dd className="col-span-2 text-[10px] text-muted-foreground">{status}</dd>
                        </div>
                    })}
                </dl>
            </section>
            {supported && <>
                <div className="flex flex-wrap gap-2">
                    <Link href={trackerChartHref(symbol,market)} className={action}>Tam grafik</Link>
                    <Link href={trackerAlarmHref(symbol,market)} className={action}>Alarm kur</Link>
                    <Link href={"/ai?" + new URLSearchParams({symbol,market})} className={action}>AI analizi</Link>
                </div>
                <section className="space-y-2 border-t border-border pt-4">
                    <label className="block">İzleme listesi
                        <select className="mt-2 block h-10 w-full rounded border border-border bg-base px-2" value={list?.id ?? ""} disabled={!available.length || add.isPending} onChange={event => { setListId(event.target.value); add.reset() }}>
                            {!list && <option value="">Liste seçin</option>}
                            {available.map(entry => <option key={entry.id} value={entry.id}>{entry.name} ({entry.symbols.length})</option>)}
                        </select>
                    </label>
                    {list && <p className="text-muted-foreground">Bu listeye bağlı alarmlar eklenen sembolü de izler.</p>}
                    {available.length ? <button type="button" className={action + " w-full"} disabled={!list || included || add.isPending || add.isSuccess} onClick={() => add.mutate()}>
                        {add.isPending ? "Kaydediliyor…" : add.isSuccess ? "Listeye eklendi" : included ? "Listede mevcut" : "Listeye ekle"}
                    </button> : <Link href="/alarms?manage=watchlists#watchlists" className={action}>Listeleri yönet</Link>}
                    {lists.isError && <p role="alert">Listeler yenilenemedi.</p>}
                    {add.isError && <p role="alert">Liste güncellenemedi. Üyeleri kontrol edip tekrar deneyin.</p>}
                </section>
            </>}
        </div>
    </dialog>
}
