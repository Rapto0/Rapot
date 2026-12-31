"use client"

import { useEffect, useState, type FormEvent } from "react"
import { FlashPrice, SymbolSummary } from "./symbol-summary"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { fetchMarketScreener } from "@/lib/api/ops-api"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import {
    SCREENER_LABELS, screenerColumns, screenerKey, screenerMetric, screenerPeriods,
    type ScreenerCriterion, type ScreenerField, type ScreenerMetric, type ScreenerRequest,
} from "@/lib/market-screener"
import { rsiSourceTime, trackerNumber, TRACKER_PAGE_SIZES, type TrackerMarket } from "@/lib/rsi-tracker"

const initialRequest: ScreenerRequest = {
    market: "BIST", search: "", filters: [], sort: null, descending: false, page: 1, limit: 25,
}
const fields = Object.entries(SCREENER_LABELS) as [ScreenerField, string][]
const labelClass = "grid min-w-0 gap-1 text-xs text-muted-foreground"
const inputClass = "h-11 min-w-0 text-base sm:text-sm"
type DraftCriterion = { id: number; metric: ScreenerMetric; minimum: string; maximum: string }

function metricName(field: ScreenerField, market: TrackerMarket) {
    if (market === "BIST" && field === "change_pct") return "Günlük değişim"
    if (market === "BIST" && field === "volume_24h") return "Son seans hacmi (adet)"
    return SCREENER_LABELS[field]
}

function MetricSelect({ label, value, onChange, market, symbol = false }: {
    market: TrackerMarket
    label: string; value: ScreenerMetric | null; onChange: (metric: ScreenerMetric | null) => void; symbol?: boolean;
}) {
    const periods = value ? screenerPeriods(value.field, market) : []
    return <>
        <label className={labelClass}>{label}
            <Select className={inputClass} value={value?.field ?? "symbol"}
                onChange={event => onChange(event.target.value === "symbol" ? null : screenerMetric(event.target.value as ScreenerField))}>
                {symbol && <option value="symbol">Sembol</option>}
                {fields.map(([key]) => <option key={key} value={key}>{metricName(key,market)}</option>)}
            </Select>
        </label>
        {value && periods.length > 0 && <label className={labelClass}>{label} periyodu
            <Select className={inputClass} value={value.period} onChange={event => onChange({ ...value, period: event.target.value })}>
                {periods.map(period => <option key={period} value={period}>{period}</option>)}
            </Select>
        </label>}
    </>
}

export function MarketScreener({ initialMarket }: { initialMarket: TrackerMarket }) {
    const { allowed, sessionKey } = usePrivateMarket()
    const [request, setRequest] = useState(() => ({ ...initialRequest, market: initialMarket }))
    const [settings, setSettings] = useState(request)
    const [filters, setFilters] = useState<DraftCriterion[]>([])
    const [nextFilterId, setNextFilterId] = useState(1)
    const [detail, showDetail] = useState("")
    const [selected, setSelected] = useState("")
    const setDetail = (symbol: string) => { showDetail(symbol); if (symbol) setSelected(symbol) }
    const [formError, setFormError] = useState("")
    const interval = request.market === "BIST" ? 120_000 : 30_000
    const scan = useQuery({
        queryKey: ["market-screener", sessionKey, request],
        queryFn: async ({ signal }) => {
            try {
                return await fetchMarketScreener(request, signal)
            } catch (error) {
                if (request.snapshot_id && !signal.aborted && (error as {status?: number})?.status === 409) {
                    setRequest(current => current === request ? { ...current, page: 1, snapshot_id: undefined } : current)
                }
                throw error
            }
        },
        enabled: allowed,
        retry: false,
        staleTime: 0,
        refetchInterval: request.snapshot_id ? false : interval,
        gcTime: 0,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
    })
    const { isFetching: fetchingScan, refetch: refetchScan } = scan
    useEffect(() => {
        if (!allowed) return
        const changed = () => {
            if (document.hidden) return
            if (request.snapshot_id) setRequest({ ...request, page: 1, snapshot_id: undefined })
            else if (!fetchingScan) void refetchScan()
        }
        const timer = request.snapshot_id ? window.setTimeout(changed, interval) : undefined
        if (request.market === "BIST") window.addEventListener("rapot:bist-version", changed)
        return () => {
            window.clearTimeout(timer)
            window.removeEventListener("rapot:bist-version", changed)
        }
    }, [allowed, request, interval, fetchingScan, refetchScan])
    const columns = screenerColumns(request)
    const result = allowed ? scan.data : undefined

    function sortRows(sort: ScreenerMetric | null) {
        const same = sort && request.sort ? screenerKey(sort) === screenerKey(request.sort) : sort === request.sort
        const descending = same ? !request.descending : false
        setRequest({ ...request, sort, descending, page: 1, snapshot_id: undefined })
        if (settings.market === request.market) setSettings({ ...settings, sort, descending })
    }

    function switchMarket(market: TrackerMarket) {
        function adapt(metric: ScreenerMetric) {
            return metric.period && !screenerPeriods(metric.field, market).includes(metric.period)
                ? screenerMetric(metric.field) : metric
        }
        setSettings({ ...settings, market, search: "", sort: settings.sort && adapt(settings.sort) })
        setFilters(filters.map(item => ({ ...item, metric: adapt(item.metric) })))
    }

    function submit(event: FormEvent) {
        event.preventDefault()
        const active: ScreenerCriterion[] = []
        for (const filter of filters) {
            const minimum = filter.minimum.trim() ? Number(filter.minimum) : undefined
            const maximum = filter.maximum.trim() ? Number(filter.maximum) : undefined
            if (minimum === undefined && maximum === undefined) {
                setFormError("Her koşul için en az bir sınır girin.")
                return
            }
            if ((minimum !== undefined && !Number.isFinite(minimum)) || (maximum !== undefined && !Number.isFinite(maximum)) ||
                (minimum !== undefined && maximum !== undefined && minimum > maximum)) {
                setFormError("Geçerli sınırlar girin. Alt sınır üst sınırı geçemez.")
                return
            }
            active.push({ metric: filter.metric, minimum, maximum })
        }
        setFormError("")
        const next = { ...settings, search: settings.search.trim(), filters: active, page: 1, snapshot_id: undefined }
        if (JSON.stringify(next) === JSON.stringify(request)) void scan.refetch()
        else setRequest(next)
    }

    function updateFilter(id: number, change: Partial<DraftCriterion>) {
        setFilters(values => values.map(item => item.id === id ? { ...item, ...change } : item))
    }

    if (!allowed) return null
    return <section className="min-w-0 overflow-hidden rounded border border-border bg-surface" aria-label="Tam evren taraması">
        {detail && <SymbolSummary symbol={detail} market={request.market} onDismiss={() => setDetail("")}/>}
        <form onSubmit={submit} className="space-y-3 border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-end gap-3">
                <label className={labelClass}>Piyasa
                    <Select className={inputClass} value={settings.market} onChange={event => switchMarket(event.target.value === "Kripto" ? "Kripto" : "BIST")}>
                        <option value="BIST">BIST</option><option value="Kripto">Binance Spot · USDT</option>
                    </Select>
                </label>
                <label className={labelClass}>Sembol ara
                    <Input className={inputClass} type="search" maxLength={24} value={settings.search} onChange={event => setSettings({ ...settings, search: event.target.value })} />
                </label>
                <MetricSelect market={settings.market} label="Sırala" symbol value={settings.sort} onChange={sort => setSettings({ ...settings, sort })} />
                <label className={labelClass}>Sıra
                    <Select className={inputClass} value={settings.descending ? "desc" : "asc"} onChange={event => setSettings({ ...settings, descending: event.target.value === "desc" })}>
                        <option value="asc">Artan</option><option value="desc">Azalan</option>
                    </Select>
                </label>
            </div>
            {filters.map((filter, index) => <fieldset key={filter.id} className="flex flex-wrap items-end gap-2 border-t border-border pt-3" aria-label={`Koşul ${index + 1}`}>
                <MetricSelect market={settings.market} label={`Koşul ${index + 1}`} value={filter.metric} onChange={metric => metric && updateFilter(filter.id, { metric })} />
                <label className={labelClass}>En az<Input className={`${inputClass} w-28`} type="number" step="any" value={filter.minimum} onChange={event => updateFilter(filter.id, { minimum: event.target.value })} /></label>
                <label className={labelClass}>En çok<Input className={`${inputClass} w-28`} type="number" step="any" value={filter.maximum} onChange={event => updateFilter(filter.id, { maximum: event.target.value })} /></label>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setFilters(values => values.filter(item => item.id !== filter.id))} aria-label={`Koşul ${index + 1} kaldır`}>Kaldır</Button>
            </fieldset>)}
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={filters.length >= 8} onClick={() => {
                    setFilters(values => [...values, { id: nextFilterId, metric: screenerMetric("rsi"), minimum: "", maximum: "" }])
                    setNextFilterId(value => value + 1)
                }}>Koşul ekle</Button>
                <Button type="submit" className="min-h-11" disabled={scan.isFetching}>Tara</Button>
            </div>
            {settings.market === "BIST" && <p className="text-xs text-muted-foreground">Fiyat ve değişim en az 15 dakika gecikmeli veya son kapanıştan gelir. Hacim son tamamlanan seansa aittir. Eksik veri filtreye girmez.</p>}
            {(settings.sort?.field === "ema_trend" || filters.some(item => item.metric.field === "ema_trend")) &&
                <p className="text-xs text-muted-foreground">Fiyat son kapanmış mumun EMA20 değerinin üstündeyse +1, eşitse 0, altındaysa −1.</p>}
            {formError && <p role="alert" className="text-xs text-loss">{formError}</p>}
        </form>
        <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-xs text-muted-foreground">
            {scan.isFetching && <span>Tarama yapılıyor…</span>}
            {scan.isError && <span role="alert">Tarama alınamadı. Yeniden denemek için Tara’ya basın.</span>}
            {result && <><span>{result.matched} eşleşme · {result.candidates} incelenen · {result.universe} {result.market} sembolü</span>
                <span>Tarama {rsiSourceTime(result.observed_at)} TSİ{result.snapshot_id && ` · sürüm ${result.snapshot_id.slice(0, 6)}`}{selected && ` · seçili ${selected}`}</span></>}
            {result && result.candidates > 0 && result.coverage.price === 0 && <span>Seçimde hazır güncel fiyat yok.</span>}
        </div>
        <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
                <caption className="sr-only">Piyasa taraması sonuçları ve veri kapsamı</caption>
                <thead className="bg-raised text-xs text-muted-foreground"><tr>
                    <th scope="col" className="px-4 py-3 text-left" aria-sort={request.sort ? undefined : request.descending ? "descending" : "ascending"}>
                        <button className="min-h-9 hover:underline" type="button" onClick={() => sortRows(null)}>Sembol {!request.sort && (request.descending ? "↓" : "↑")}</button>
                    </th>
                    {columns.map(metric => {
                        const key = screenerKey(metric)
                        const selected = request.sort && screenerKey(request.sort) === key
                        const unit = metric.field === "price" ? request.market === "BIST" ? "TRY" : "USDT"
                            : metric.field === "volume_24h" && request.market === "Kripto" ? "USDT" : ""
                        return <th scope="col" key={key} className="px-4 py-3 text-right" aria-sort={selected ? request.descending ? "descending" : "ascending" : undefined}>
                            <button className="min-h-9 hover:underline" type="button" onClick={() => sortRows(metric)}>
                                {metricName(metric.field,request.market)} {metric.period ?? unit} {selected && (request.descending ? "↓" : "↑")}
                            </button>
                            {result && <span className="block font-normal">{result.coverage[key] ?? 0}/{result.candidates} veri</span>}
                        </th>
                    })}
                </tr></thead>
                <tbody>
                    {result?.rows.map(row => <tr key={request.market + row.symbol} aria-selected={selected === row.symbol} onClick={() => setDetail(row.symbol)} className="cursor-pointer border-b border-border even:bg-raised/30 hover:bg-raised aria-selected:outline aria-selected:outline-brand">
                        <th scope="row" className="px-4 py-2 text-left"><button type="button" className="inline-flex min-h-9 items-center underline-offset-4 hover:underline" onClick={() => setDetail(row.symbol)} aria-label={row.symbol + " özetini aç"}>{row.symbol}</button></th>
                        {columns.map(metric => {
                            const key = screenerKey(metric)
                            const reading = row.values[key]
                            return <td key={key} className="px-4 py-2 text-right font-mono tabular-nums" title={reading ? `${reading.kind === "closed" ? "Mum sonu" : "İşlem"} ${rsiSourceTime(reading.as_of)} TSİ · ${reading.source}${reading.warmup_bars ? ` · ${reading.warmup_bars} mum` : ""}` : "Hazır veri yok"}>
                                {metric.field === "price" ? <FlashPrice price={reading?.value}>{trackerNumber(reading?.value)}</FlashPrice>
                                    : reading && metric.field === "ema_trend" ? reading.value > 0 ? "Üstünde (+1)" : reading.value < 0 ? "Altında (−1)" : "Eşit (0)"
                                    : trackerNumber(reading?.value)}{reading && metric.field === "change_pct" ? "%" : ""}
                                {reading?.kind === "live" && <span className="block font-sans text-[10px] text-muted-foreground">{metric.period ? "Gelişen" : "Kesit"} · {rsiSourceTime(reading.as_of)}</span>}
                                {reading?.kind === "closed" && <span className="block font-sans text-[10px] text-muted-foreground">{request.market === "BIST" ? (reading.source === "bist_delayed" ? "Gecikmeli" : "Kapanış") + " · " + rsiSourceTime(reading.as_of) : reading.source === "binance_checkpoint" ? "Son kapanış · " + rsiSourceTime(reading.as_of) : "Kapanmış mum"}</span>}
                            </td>
                        })}
                    </tr>)}
                    {result?.matched === 0 && <tr><td colSpan={columns.length + 1} className="h-24 px-4 text-center text-muted-foreground">Hazır verilerde koşulları karşılayan sembol yok.</td></tr>}
                </tbody>
            </table>
        </div>
        {result && <nav aria-label="Tarama sayfaları" className="flex flex-wrap items-center justify-end gap-3 border-t border-border p-3 text-xs">
            <label>Sayfada <Select aria-label="Sayfa başına sembol" value={request.limit} onChange={event => {
                const limit = Number(event.target.value)
                setSettings({ ...settings, limit })
                setRequest({ ...request, page: 1, limit, snapshot_id: undefined })
            }}>{TRACKER_PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}</Select></label>
            <Button type="button" variant="outline" disabled={result.page <= 1 || scan.isFetching} onClick={() => setRequest({ ...request, page: result.page - 1, snapshot_id: result.snapshot_id })}>Önceki</Button>
            <span>{result.page} / {result.pages}</span>
            <Button type="button" variant="outline" disabled={result.page >= result.pages || scan.isFetching} onClick={() => setRequest({ ...request, page: result.page + 1, snapshot_id: result.snapshot_id })}>Sonraki</Button>
        </nav>}
    </section>
}
