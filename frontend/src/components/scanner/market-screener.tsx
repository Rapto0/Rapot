"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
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
import { rsiSourceTime, trackerChartHref, trackerNumber, type TrackerMarket } from "@/lib/rsi-tracker"

const initialRequest: ScreenerRequest = {
    market: "BIST", search: "", filters: [], sort: null, descending: false, page: 1,
}
const fields = Object.entries(SCREENER_LABELS) as [ScreenerField, string][]
const labelClass = "grid min-w-0 gap-1 text-xs text-muted-foreground"
const inputClass = "h-11 min-w-0 text-base sm:text-sm"
type DraftCriterion = { id: number; metric: ScreenerMetric; minimum: string; maximum: string }

function MetricSelect({ label, value, onChange, symbol = false }: {
    label: string; value: ScreenerMetric | null; onChange: (metric: ScreenerMetric | null) => void; symbol?: boolean;
}) {
    const periods = value ? screenerPeriods(value.field) : []
    return <>
        <label className={labelClass}>{label}
            <Select className={inputClass} value={value?.field ?? "symbol"}
                onChange={event => onChange(event.target.value === "symbol" ? null : screenerMetric(event.target.value as ScreenerField))}>
                {symbol && <option value="symbol">Sembol</option>}
                {fields.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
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
    const [formError, setFormError] = useState("")
    const scan = useQuery({
        queryKey: ["market-screener", sessionKey, request],
        queryFn: ({ signal }) => fetchMarketScreener(request, signal),
        enabled: allowed,
        retry: false,
        staleTime: 0,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
    })
    const columns = screenerColumns(request)
    const result = allowed ? scan.data : undefined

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
        const next = { ...settings, search: settings.search.trim(), filters: active, page: 1 }
        if (JSON.stringify(next) === JSON.stringify(request)) void scan.refetch()
        else setRequest(next)
    }

    function updateFilter(id: number, change: Partial<DraftCriterion>) {
        setFilters(values => values.map(item => item.id === id ? { ...item, ...change } : item))
    }

    if (!allowed) return null
    return <section className="min-w-0 overflow-hidden rounded border border-border bg-surface" aria-label="Tam evren taraması">
        <form onSubmit={submit} className="space-y-3 border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-end gap-3">
                <label className={labelClass}>Piyasa
                    <Select className={inputClass} value={settings.market} onChange={event => setSettings({ ...settings, market: event.target.value === "Kripto" ? "Kripto" : "BIST", search: "" })}>
                        <option value="BIST">BIST</option><option value="Kripto">Binance Spot · USDT</option>
                    </Select>
                </label>
                <label className={labelClass}>Sembol ara
                    <Input className={inputClass} type="search" maxLength={24} value={settings.search} onChange={event => setSettings({ ...settings, search: event.target.value })} />
                </label>
                <MetricSelect label="Sırala" symbol value={settings.sort} onChange={sort => setSettings({ ...settings, sort })} />
                <label className={labelClass}>Sıra
                    <Select className={inputClass} value={settings.descending ? "desc" : "asc"} onChange={event => setSettings({ ...settings, descending: event.target.value === "desc" })}>
                        <option value="asc">Artan</option><option value="desc">Azalan</option>
                    </Select>
                </label>
            </div>
            {filters.map((filter, index) => <fieldset key={filter.id} className="flex flex-wrap items-end gap-2 border-t border-border pt-3" aria-label={`Koşul ${index + 1}`}>
                <MetricSelect label={`Koşul ${index + 1}`} value={filter.metric} onChange={metric => metric && updateFilter(filter.id, { metric })} />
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
            {formError && <p role="alert" className="text-xs text-loss">{formError}</p>}
        </form>
        <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-xs text-muted-foreground">
            {scan.isFetching && <span>Tarama yapılıyor…</span>}
            {scan.isError && <span role="alert">Tarama alınamadı. Yeniden denemek için Tara’ya basın.</span>}
            {result && <><span>{result.matched} eşleşme · {result.candidates} incelenen · {result.universe} {result.market} sembolü</span>
                <span>Tarama {rsiSourceTime(result.observed_at)} TSİ</span></>}
            {result && result.candidates > 0 && result.coverage.price === 0 && <span>Seçimde hazır güncel fiyat yok.</span>}
        </div>
        <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
                <caption className="sr-only">Piyasa taraması sonuçları ve veri kapsamı</caption>
                <thead className="bg-raised text-xs text-muted-foreground"><tr>
                    <th scope="col" className="px-4 py-3 text-left">Sembol</th>
                    {columns.map(metric => {
                        const key = screenerKey(metric)
                        return <th scope="col" key={key} className="px-4 py-3 text-right">
                            {SCREENER_LABELS[metric.field]} {metric.period ?? (metric.field !== "change_pct" ? request.market === "BIST" ? "TRY" : "USDT" : "")}
                            {result && <span className="block font-normal">{result.coverage[key] ?? 0}/{result.candidates} veri</span>}
                        </th>
                    })}
                </tr></thead>
                <tbody>
                    {result?.rows.map(row => <tr key={row.symbol} className="border-b border-border even:bg-raised/30">
                        <th scope="row" className="px-4 py-2 text-left"><Link href={trackerChartHref(row.symbol, request.market)} className="inline-flex min-h-9 items-center underline-offset-4 hover:underline">{row.symbol}</Link></th>
                        {columns.map(metric => {
                            const key = screenerKey(metric)
                            const reading = row.values[key]
                            return <td key={key} className="px-4 py-2 text-right font-mono tabular-nums" title={reading ? `${rsiSourceTime(reading.as_of)} TSİ · ${reading.source}` : "Hazır veri yok"}>
                                {trackerNumber(reading?.value)}{reading && metric.field === "change_pct" ? "%" : ""}
                                {reading?.kind === "closed" && <span className="block font-sans text-[10px] text-muted-foreground">Kapanmış mum</span>}
                            </td>
                        })}
                    </tr>)}
                    {result?.matched === 0 && <tr><td colSpan={columns.length + 1} className="h-24 px-4 text-center text-muted-foreground">Hazır verilerde koşulları karşılayan sembol yok.</td></tr>}
                </tbody>
            </table>
        </div>
        {result && <nav aria-label="Tarama sayfaları" className="flex items-center justify-end gap-3 border-t border-border p-3 text-xs">
            <Button type="button" variant="outline" disabled={result.page <= 1 || scan.isFetching} onClick={() => setRequest({ ...request, page: result.page - 1 })}>Önceki</Button>
            <span>{result.page} / {result.pages}</span>
            <Button type="button" variant="outline" disabled={result.page >= result.pages || scan.isFetching} onClick={() => setRequest({ ...request, page: result.page + 1 })}>Sonraki</Button>
        </nav>}
    </section>
}
