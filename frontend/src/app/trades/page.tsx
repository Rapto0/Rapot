"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { TradeAnalytics } from "@/components/trades/trade-analytics"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/ui/page-shell"
import { KpiRibbon } from "@/components/ui/kpi-ribbon"
import { FilterChips, type FilterChipOption } from "@/components/ui/filter-chips"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useSession } from "@/lib/hooks/use-session"
import { TRADE_HISTORY_LIMIT, useOpenTradeExposure, useTradeAnalytics, useTrades, useTradeStats } from "@/lib/hooks/use-trades"
import { useBinanceTickerFeed } from "@/lib/hooks/use-binance-ticker"
import { ApiError } from "@/lib/api/core"
import type { TradeCurrency } from "@/lib/api/types"
import { formatDate, cn } from "@/lib/utils"
import { formatMetric, formatMetricPercent, metricTextClass, metricTone } from "@/lib/metric-display"
import { readTradeQuote, valueOpenExposure, valueOpenTrade } from "@/lib/trade-valuation"
import { EmptyState } from "@/components/shared/error-boundary"
import { History, RefreshCw } from "lucide-react"

type StatusFilter = "all" | "OPEN" | "CLOSED" | "CANCELLED"

const STATUS_OPTIONS = [
  { value: "all", label: "Tümü" },
  { value: "OPEN", label: "Açık" },
  { value: "CLOSED", label: "Kapalı" },
  { value: "CANCELLED", label: "İptal" },
] as const satisfies readonly FilterChipOption<StatusFilter>[]

const CURRENCIES = ["TRY", "USDT"] as const
const PRICE_TIME = new Intl.DateTimeFormat("tr-TR", { timeStyle: "medium", timeZone: "Europe/Istanbul" })

function amountLabel(value: number | null | undefined, currency: TradeCurrency | null, decimals = 2, signed = false) {
  const formatted = formatMetric(value, decimals, signed)
  return formatted === "—" || !currency ? formatted : `${formatted} ${currency}`
}

export default function TradesPage() {
  const session = useSession()
  const allowed = Boolean(session?.user.is_admin && !session.user.disabled)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [now, setNow] = useState(Date.now)

  const { data: trades, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useTrades({ status: statusFilter })
  const statsQuery = useTradeStats()
  const stats = statsQuery.data
  const exposureQuery = useOpenTradeExposure()
  const analyticsQuery = useTradeAnalytics()

  const accessDenied = error instanceof ApiError && (error.status === 401 || error.status === 403)
  const rows = allowed && !accessDenied ? trades : undefined
  const groups = allowed && !accessDenied && !exposureQuery.isError ? exposureQuery.data : undefined
  const symbols = useMemo(() => {
    const selected = new Set<string>()
    for (const group of groups ?? []) if (group.symbol && group.priceable) selected.add(group.symbol)
    for (const trade of rows ?? []) if (trade.status === "OPEN" && trade.pricingSymbol) selected.add(trade.pricingSymbol)
    return [...selected]
  }, [groups, rows])
  const crypto = useBinanceTickerFeed(symbols, { paused: !allowed || accessDenied, flushIntervalMs: 1000, firstFlushMs: 0 })
  const live = useMemo(() => groups ? valueOpenExposure(groups, crypto, now) : undefined, [groups, crypto, now])

  useEffect(() => {
    if (!symbols.length) return
    const timer = window.setInterval(() => setNow(Date.now()), 5_000)
    return () => window.clearInterval(timer)
  }, [symbols.length])

  if (!allowed || accessDenied) {
    return (
      <PageShell
        label="İşlemler"
        title="İşlem geçmişi"
        description="Açık pozisyonlar ve kapanmış işlem kayıtları."
      >
        <section className="space-y-3 border border-border bg-surface p-5">
          <p className="text-sm text-muted-foreground">
            {session && !(error instanceof ApiError && error.status === 401) ? "İşlem geçmişi için yönetici yetkisi gerekiyor." : "İşlem geçmişini görmek için yönetici hesabınızla giriş yapın."}
          </p>
          <Link href="/login?next=%2Ftrades" className="inline-flex min-h-11 items-center rounded-sm border border-border px-4 text-sm hover:bg-raised">
            Giriş yap
          </Link>
        </section>
      </PageShell>
    )
  }

  return (
    <PageShell
      label="İşlemler"
      title="İşlem geçmişi"
      description="Açık kripto pozisyonları Binance Spot fiyatlarıyla değerlenir. Kâr ve zarar işlem para biriminde gösterilir."
      actions={
        <Button type="button" variant="outline" size="sm" className="min-h-11 gap-1.5" onClick={() => {
          if (symbols.length && crypto.status !== "connected") crypto.reconnect()
          void Promise.all([refetch(), statsQuery.refetch(), exposureQuery.refetch(), analyticsQuery.refetch()])
        }} disabled={isFetching || statsQuery.isFetching || exposureQuery.isFetching || analyticsQuery.isFetching}>
          <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
          Yenile
        </Button>
      }
    >
      <KpiRibbon
        columnsClassName="grid-cols-3"
        items={[
          { label: "Açık", value: formatMetric(stats?.open, 0) },
          { label: "Kapalı", value: formatMetric(stats?.closed, 0) },
          {
            label: "Kazanma Oranı",
            value: formatMetricPercent(stats?.winRate, 1),
            tone: metricTone(stats?.winRate, 50),
          },
        ]}
      />
      {statsQuery.isError && <p role="status" className="text-xs text-warning">İşlem özeti yenilenemedi.</p>}
      <section aria-label="Para birimine göre kâr ve zarar" className="grid gap-3 sm:grid-cols-2">
        {CURRENCIES.map(currency => {
          const current = live?.totals[currency]
          const realized = stats?.realizedPnL[currency]
          return <article key={currency} className="min-w-0 space-y-3 border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold text-foreground">{currency}</h2>
            <dl className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Gerçekleşmiş PnL</dt>
                <dd className={cn("mono-numbers break-words text-base font-semibold", metricTextClass(realized))}>{amountLabel(realized, currency, 2, true)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Gerçekleşmemiş PnL</dt>
                <dd className={cn("mono-numbers break-words text-base font-semibold", metricTextClass(current?.amount))}>{amountLabel(current?.amount, currency, 2, true)}</dd>
              </div>
            </dl>
            {current && <p className="text-xs text-muted-foreground">
              {current.positions === 0 ? "Açık pozisyon yok" : `${current.valued} / ${current.positions} açık pozisyon değerlendirildi`}
            </p>}
          </article>
        })}
      </section>
      {exposureQuery.isError && <p role="status" className="text-xs text-warning">Açık pozisyon toplamları yüklenemedi.</p>}
      {!!live?.unsupported && <p className="text-xs text-muted-foreground">{live.unsupported} açık pozisyonun para birimi TRY veya USDT olarak belirlenemedi.</p>}

      <TradeAnalytics data={analyticsQuery.data} isError={analyticsQuery.isError} />

      <section className="border border-border bg-surface p-3">
        <FilterChips
          label="Durum"
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={setStatusFilter}
        />
      </section>

      <section className="border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
          <span className="label-uppercase">Kayıtlar</span>
          {dataUpdatedAt > 0 && <span className="text-xs text-muted-foreground">En yeni {TRADE_HISTORY_LIMIT} kayıt · Son alım {new Date(dataUpdatedAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</span>}
        </div>

        <Table className="min-w-[900px]">
          <TableHeader>
            <TableRow>
              <TableHead>Sembol</TableHead>
              <TableHead>Piyasa</TableHead>
              <TableHead>Yön</TableHead>
              <TableHead className="text-right">Giriş</TableHead>
              <TableHead className="text-right">Canlı fiyat</TableHead>
              <TableHead className="text-right">Miktar</TableHead>
              <TableHead className="text-right">Gerçekleşmiş PnL</TableHead>
              <TableHead className="text-right">Gerçekleşmemiş PnL</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead className="text-right">Tarih</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={10} className="py-8 text-center text-xs text-muted-foreground">
                  Yükleniyor...
                </TableCell>
              </TableRow>
            ) : null}

            {isError ? (
              <TableRow>
                <TableCell colSpan={10} className="py-8 text-center text-xs text-loss">
                  {trades ? "İşlem listesi yenilenemedi. Son başarılı kayıtlar gösteriliyor." : "İşlem listesi yüklenemedi."}
                </TableCell>
              </TableRow>
            ) : null}

            {!isLoading && !isError && !rows?.length ? (
              <TableRow>
                <TableCell colSpan={10}>
                  <EmptyState icon={History} title="İşlem bulunamadı" description="Seçili filtreye uygun kayıt yok." />
                </TableCell>
              </TableRow>
            ) : null}

            {rows?.map(trade => {
              const quote = trade.status === "OPEN" && trade.pricingSymbol ? readTradeQuote(crypto, trade.pricingSymbol, now) : null
              const valuation = isError ? null : valueOpenTrade(trade, quote)
              return (
                <TableRow key={trade.id} className="hover:bg-raised">
                  <TableCell className="font-semibold text-foreground">{trade.symbol}</TableCell>
                  <TableCell>
                    <Badge variant={trade.marketType === "BIST" ? "bist" : "crypto"}>{trade.marketType}</Badge>
                  </TableCell>
                  <TableCell>
                    <span className={cn("signal-badge", trade.direction === "BUY" ? "signal-buy" : trade.direction === "SELL" ? "signal-sell" : "text-muted-foreground")}>
                      {trade.direction === "BUY" ? "AL" : trade.direction === "SELL" ? "SAT" : "—"}
                    </span>
                  </TableCell>
                  <TableCell className="mono-numbers text-right">
                    {amountLabel(trade.entryPrice, trade.currency, 4)}
                  </TableCell>
                  <TableCell className="mono-numbers text-right">
                    {amountLabel(quote?.price, trade.currency, 4)}
                    {trade.status === "OPEN" && trade.pricingSymbol && <div className={cn("text-xs", quote?.live ? "text-muted-foreground" : "text-warning")}>
                      {quote ? `${quote.live ? "Binance" : "Son kayıt"} · ${PRICE_TIME.format(quote.sourceAt)} TSİ` : "Fiyat bekleniyor"}
                    </div>}
                  </TableCell>
                  <TableCell className="mono-numbers text-right">{formatMetric(trade.quantity, 4)}</TableCell>
                  <TableCell className="text-right">
                    <div className={cn("mono-numbers", metricTextClass(trade.pnl))}>
                      {amountLabel(trade.pnl, trade.currency, 2, true)}
                    </div>
                    <div className={cn("mono-numbers text-[10px]", metricTextClass(trade.pnlPercent))}>
                      {formatMetricPercent(trade.pnlPercent, 2, true)}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className={cn("mono-numbers", metricTextClass(valuation?.amount))}>{amountLabel(valuation?.amount, trade.currency, 2, true)}</div>
                    {valuation && <div className={cn("mono-numbers text-[10px]", metricTextClass(valuation.percent))}>{formatMetricPercent(valuation.percent, 2, true)}</div>}
                  </TableCell>
                  <TableCell>
                    <Badge variant={trade.status === "OPEN" ? "default" : "secondary"}>
                      {trade.status === "OPEN" ? "Açık" : trade.status === "CLOSED" ? "Kapalı" : trade.status === "CANCELLED" ? "İptal" : "Bilinmiyor"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">{trade.createdAt ? formatDate(trade.createdAt) : "—"}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </section>
    </PageShell>
  )
}
