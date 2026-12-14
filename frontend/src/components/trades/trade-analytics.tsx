"use client"

import { memo, useState } from "react"
import dynamic from "next/dynamic"
import { Button } from "@/components/ui/button"
import type { ApiTradeAnalytics, TradeCurrency, TradeCurrencyAnalytics, TradeSymbolPnl } from "@/lib/api/types"
import { formatMetric, metricTextClass } from "@/lib/metric-display"
import { cn } from "@/lib/utils"

const Curve = dynamic(() => import("./trade-pnl-curve").then(module => module.TradePnlCurve), {
    ssr: false,
    loading: () => <p className="grid h-56 place-items-center text-xs text-muted-foreground sm:h-64">Grafik hazırlanıyor…</p>,
})
const CURRENCIES = ["TRY", "USDT"] as const
const PAGE_SIZE = 8
const DATE = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" })

function amount(value: number | null, currency: TradeCurrency, signed = false) {
    return value == null ? "—" : `${formatMetric(value, 2, signed && value !== 0)} ${currency}`
}

function SymbolDistribution({ values, currency }: { values: TradeSymbolPnl[]; currency: TradeCurrency }) {
    const [page, setPage] = useState(0)
    if (!values.length) return <p className="text-xs text-muted-foreground">Kâr/zararı kayıtlı sembol yok.</p>
    const pages = Math.ceil(values.length / PAGE_SIZE)
    const visiblePage = Math.min(page, pages - 1)
    const visible = values.slice(visiblePage * PAGE_SIZE, (visiblePage + 1) * PAGE_SIZE)
    const maxMagnitude = values.reduce((max, item) => Math.max(max, Math.abs(item.pnl ?? 0)), 0)

    return <>
        <ul aria-label={`${currency} sembol kâr/zarar dağılımı`} className="divide-y divide-border">
            {visible.map(item => {
                const value = item.pnl ?? 0
                const width = maxMagnitude ? Math.abs(value) / maxMagnitude * 50 : 0
                return <li key={item.symbol} className="grid min-h-9 grid-cols-[minmax(4rem,1fr)_minmax(2.5rem,1.2fr)_minmax(4rem,max-content)] items-center gap-2 py-1.5 text-xs">
                    <span className="break-all">{item.symbol || "Sembol eksik"}</span>
                    <span aria-hidden="true" className="relative h-2 overflow-hidden rounded-sm bg-background">
                        <span className="absolute inset-y-0 left-1/2 border-l border-muted-foreground/55" />
                        <span className={cn("absolute inset-y-0 rounded-sm", value < 0 ? "right-1/2 bg-loss" : "left-1/2 bg-profit")} style={{ width: `${width}%` }} />
                    </span>
                    <span className={cn("mono-numbers break-words text-right", metricTextClass(item.pnl || null))}>
                        {formatMetric(item.pnl, 2, item.pnl !== 0)}
                        <span className="sr-only"> {currency}</span>
                    </span>
                </li>
            })}
        </ul>
        {pages > 1 && <nav aria-label={`${currency} sembol dağılımı sayfaları`} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Button type="button" variant="outline" size="sm" className="min-h-10" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>Önceki</Button>
            <span>{visiblePage + 1} / {pages} · {values.length} sembol</span>
            <Button type="button" variant="outline" size="sm" className="min-h-10" disabled={visiblePage + 1 === pages} onClick={() => setPage(visiblePage + 1)}>Sonraki</Button>
        </nav>}
    </>
}

function CurrencyPanel({ currency, report }: { currency: TradeCurrency; report: TradeCurrencyAnalytics }) {
    const missingPnl = report.closed_trades - report.measured_trades
    const missingTime = report.measured_trades - report.dated_trades
    return <article className="min-w-0 space-y-3 rounded border border-border bg-surface p-4" aria-label={`${currency} işlem analizi`}>
        <h3 className="text-sm font-semibold">{currency}</h3>
        <dl className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Kümülatif PnL</dt>
                <dd className={cn("mono-numbers break-words text-base font-semibold", metricTextClass(report.chart_pnl || null))}>{amount(report.chart_pnl, currency, true)}</dd>
            </div>
            <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Maksimum düşüş</dt>
                <dd className={cn("mono-numbers break-words text-base font-semibold", report.max_drawdown ? "text-loss" : "text-muted-foreground")}>
                    {amount(report.max_drawdown, currency)}
                </dd>
                {report.drawdown_at !== null && <dd className="text-xs text-muted-foreground">Dip {DATE.format(report.drawdown_at)}</dd>}
            </div>
        </dl>
        {report.curve.length > 0 ? <Curve data={report.curve} currency={currency} />
            : <p className="grid h-24 place-items-center rounded border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                {report.closed_trades ? "Grafik için kapanış zamanı ve PnL bilgisi eksik." : "Henüz kapanan işlem yok."}
            </p>}
        {(missingPnl > 0 || missingTime > 0) && <p className="text-xs text-warning">
            Eğri {report.dated_trades} / {report.closed_trades} kapanışı kapsıyor.
            {missingPnl > 0 && ` ${missingPnl} kaydın PnL’si eksik.`}
            {missingTime > 0 && ` Kapanış zamanı eksik ${missingTime} kayıt yalnız sembol dağılımında yer alıyor.`}
        </p>}
        <section className="space-y-2 border-t border-border pt-3" aria-label={`${currency} sembol dağılımı`}>
            <h4 className="text-xs font-semibold">Sembol bazında PnL</h4>
            <SymbolDistribution values={report.symbols} currency={currency} />
        </section>
    </article>
}

export const TradeAnalytics = memo(function TradeAnalytics({ data, isError }: { data?: ApiTradeAnalytics; isError: boolean }) {
    return <section className="space-y-3" aria-label="Kapanmış işlem analizi">
        <div>
            <h2 className="text-base font-semibold">İşlem analizi</h2>
            <p className="mt-1 text-xs text-muted-foreground">Gerçekleşmiş işlemler · Başlangıç 0 · Maksimum düşüş, eğrinin önceki zirvesinden en büyük gerilemedir.</p>
        </div>
        {isError && <p role="status" className="text-xs text-warning">{data ? "Analiz yenilenemedi. Son alınan sonuçlar gösteriliyor." : "İşlem analizi yüklenemedi."}</p>}
        {!data && !isError && <p role="status" className="text-xs text-muted-foreground">İşlem analizi yükleniyor…</p>}
        {data && <>
            <div className="grid items-start gap-3 xl:grid-cols-2">
                {CURRENCIES.map(currency => <CurrencyPanel key={currency} currency={currency} report={data.currencies[currency]} />)}
            </div>
            {data.unclassified_trades > 0 && <p className="text-xs text-muted-foreground">{data.unclassified_trades} kapanışın para birimi TRY veya USDT olarak belirlenemedi.</p>}
        </>}
    </section>
})
