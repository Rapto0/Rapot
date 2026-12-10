"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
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
import { TRADE_HISTORY_LIMIT, useTrades, useTradeStats } from "@/lib/hooks/use-trades"
import { ApiError } from "@/lib/api/core"
import { formatDate, cn } from "@/lib/utils"
import { formatMetric, formatMetricPercent, formatTradePrice, metricTextClass, metricTone } from "@/lib/metric-display"
import { EmptyState } from "@/components/shared/error-boundary"
import { ArrowUpRight, Download, History, RefreshCw, Search } from "lucide-react"

type StatusFilter = "all" | "OPEN" | "CLOSED" | "CANCELLED"
type MarketFilter = "all" | "BIST" | "Kripto"
type DirectionFilter = "all" | "BUY" | "SELL"
type TradeSortKey = "date_desc" | "date_asc" | "pnl_desc" | "pnl_asc" | "pct_desc" | "pct_asc"

const STATUS_OPTIONS = [
  { value: "all", label: "Tümü" },
  { value: "OPEN", label: "Açık" },
  { value: "CLOSED", label: "Kapalı" },
  { value: "CANCELLED", label: "İptal" },
] as const satisfies readonly FilterChipOption<StatusFilter>[]

const MARKET_OPTIONS = [
  { value: "all", label: "Tümü" },
  { value: "BIST", label: "BIST" },
  { value: "Kripto", label: "Kripto" },
] as const satisfies readonly FilterChipOption<MarketFilter>[]

const DIRECTION_OPTIONS = [
  { value: "all", label: "Tümü" },
  { value: "BUY", label: "AL" },
  { value: "SELL", label: "SAT" },
] as const satisfies readonly FilterChipOption<DirectionFilter>[]

const csvSafeCell = (value: unknown): string => {
  const raw = value == null ? "" : String(value)
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded
}

export default function TradesPage() {
  const session = useSession()
  const allowed = Boolean(session?.user.is_admin && !session.user.disabled)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [marketFilter, setMarketFilter] = useState<MarketFilter>("all")
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>("all")
  const [symbolQuery, setSymbolQuery] = useState("")
  const [sortKey, setSortKey] = useState<TradeSortKey>("date_desc")

  const { data: trades, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useTrades({ status: statusFilter })
  const statsQuery = useTradeStats()
  const stats = statsQuery.data

  const accessDenied = error instanceof ApiError && (error.status === 401 || error.status === 403)
  const rawRows = useMemo(() => (accessDenied ? [] : trades ?? []), [accessDenied, trades])

  const rows = useMemo(() => {
    const query = symbolQuery.trim().toUpperCase()
    const filtered = rawRows.filter((item) => {
      if (marketFilter !== "all" && item.marketType !== marketFilter) return false
      if (directionFilter !== "all" && item.direction !== directionFilter) return false
      if (query && !item.symbol.toUpperCase().includes(query)) return false
      return true
    })

    if (sortKey === "date_desc") return filtered
    const copy = [...filtered]
    copy.sort((a, b) => {
      if (sortKey === "date_asc") {
        const ta = a.createdAt ? Date.parse(a.createdAt) : Number.POSITIVE_INFINITY
        const tb = b.createdAt ? Date.parse(b.createdAt) : Number.POSITIVE_INFINITY
        return ta - tb
      }
      const field = sortKey.startsWith("pnl_") ? "pnl" : "pnlPercent"
      const va = a[field]
      const vb = b[field]
      if (va === null && vb === null) return 0
      if (va === null) return 1
      if (vb === null) return -1
      return sortKey.endsWith("_desc") ? vb - va : va - vb
    })
    return copy
  }, [rawRows, marketFilter, directionFilter, symbolQuery, sortKey])

  const viewCounts = useMemo(() => {
    let profitable = 0
    let losing = 0
    for (const item of rows) {
      if (typeof item.pnl === "number" && Number.isFinite(item.pnl)) {
        if (item.pnl > 0) profitable++
        else if (item.pnl < 0) losing++
      }
    }
    return { profitable, losing }
  }, [rows])

  const ribbon = useMemo(() => {
    return {
      totalPnl: stats?.totalPnL,
      open: stats?.open,
      closed: stats?.closed,
      winRate: stats?.winRate,
    }
  }, [stats])

  const exportCsv = () => {
    if (!rows.length) return
    const header = "ID,Sembol,Piyasa,Yön,Giriş Fiyatı,Canlı Fiyat,Miktar,Gerçekleşmiş PnL,PnL %,Durum,Tarih"
    const lines = rows.map((item) => [
      csvSafeCell(item.id),
      csvSafeCell(item.symbol),
      csvSafeCell(item.marketType),
      csvSafeCell(item.direction === "BUY" ? "AL" : item.direction === "SELL" ? "SAT" : ""),
      csvSafeCell(item.entryPrice ?? ""),
      csvSafeCell(item.currentPrice ?? ""),
      csvSafeCell(item.quantity ?? ""),
      csvSafeCell(item.pnl ?? ""),
      csvSafeCell(item.pnlPercent !== null ? item.pnlPercent.toFixed(2) : ""),
      csvSafeCell(item.status === "OPEN" ? "Açık" : item.status === "CLOSED" ? "Kapalı" : item.status === "CANCELLED" ? "İptal" : "Bilinmiyor"),
      csvSafeCell(item.createdAt ? formatDate(item.createdAt) : ""),
    ].join(","))
    const csv = "\uFEFF" + [header, ...lines].join("\r\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "rapot-islem-gecmisi.csv"
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (!allowed || accessDenied) {
    return (
      <PageShell
        label="İşlemler"
        title="İşlem geçmişi"
        description="PnL yalnız kapanmış işlemler için kayıtlıdır. Toplam, işlemlerin kendi para birimlerini toplar; döviz dönüşümü içermez."
      >
        <section className="terminal-panel max-w-lg space-y-3 rounded-sm p-5">
          <p className="text-sm text-muted-foreground">
            {session && !(error instanceof ApiError && error.status === 401)
              ? "İşlem geçmişi için yönetici yetkisi gerekiyor."
              : "İşlem geçmişini görmek için yönetici hesabınızla giriş yapın."}
          </p>
          <Link
            href="/login?next=%2Ftrades"
            className="inline-flex min-h-10 items-center rounded-sm border border-brand/50 bg-brand/15 px-4 text-xs font-semibold text-foreground transition-colors hover:bg-brand/25"
          >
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
      description="PnL yalnız kapanmış işlemler için kayıtlıdır. Toplam, işlemlerin kendi para birimlerini toplar; döviz dönüşümü içermez."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="min-h-9 gap-1.5" disabled={!rows.length} onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            CSV indir
          </Button>
          <Button
            type="button"
            variant="brand"
            size="sm"
            className="min-h-9 gap-1.5"
            onClick={() => void Promise.all([refetch(), statsQuery.refetch()])}
            disabled={isFetching || statsQuery.isFetching}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
            Yenile
          </Button>
        </div>
      }
    >
      <KpiRibbon
        items={[
          {
            label: "Gerçekleşmiş PnL",
            value: formatMetric(ribbon.totalPnl, 2, true),
            tone: metricTone(ribbon.totalPnl),
          },
          { label: "Açık", value: formatMetric(ribbon.open, 0), tone: "brand" },
          { label: "Kapalı", value: formatMetric(ribbon.closed, 0) },
          {
            label: "Kazanma Oranı",
            value: formatMetricPercent(ribbon.winRate, 1),
            tone: metricTone(ribbon.winRate, 50),
          },
        ]}
      />
      {statsQuery.isError && <p role="status" className="text-xs text-warning">İşlem özeti yenilenemedi.</p>}

      <section className="terminal-panel space-y-3 rounded-sm p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <FilterChips label="Durum" options={STATUS_OPTIONS} value={statusFilter} onChange={setStatusFilter} />
            <FilterChips label="Piyasa" options={MARKET_OPTIONS} value={marketFilter} onChange={setMarketFilter} />
            <FilterChips label="Yön" options={DIRECTION_OPTIONS} value={directionFilter} onChange={setDirectionFilter} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                aria-label="İşlemlerde sembol ara"
                value={symbolQuery}
                onChange={(event) => setSymbolQuery(event.target.value)}
                placeholder="Sembol filtrele…"
                className="h-9 w-44 rounded-sm border border-border bg-base pl-8 pr-2.5 font-mono text-xs uppercase text-foreground focus-visible:border-brand focus-visible:outline-none"
              />
            </div>

            <select
              aria-label="İşlem sıralaması"
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as TradeSortKey)}
              className="h-9 rounded-sm border border-border bg-base px-2.5 text-xs text-foreground focus-visible:border-brand focus-visible:outline-none"
            >
              <option value="date_desc">Tarih: En yeni</option>
              <option value="date_asc">Tarih: En eski</option>
              <option value="pnl_desc">PnL: Yüksek → Düşük</option>
              <option value="pnl_asc">PnL: Düşük → Yüksek</option>
              <option value="pct_desc">PnL %: Yüksek → Düşük</option>
              <option value="pct_asc">PnL %: Düşük → Yüksek</option>
            </select>
          </div>
        </div>
      </section>

      <section className="terminal-panel overflow-hidden rounded-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-raised/40 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="label-uppercase">Kayıtlar</span>
            <span className="mono-numbers rounded-sm border border-border bg-base px-2 py-0.5 text-[11px] text-muted-foreground">
              {rows.length} görünür
            </span>
            {viewCounts.profitable > 0 && (
              <span className="mono-numbers text-[11px] text-profit">+{viewCounts.profitable} kârlı</span>
            )}
            {viewCounts.losing > 0 && (
              <span className="mono-numbers text-[11px] text-loss">{viewCounts.losing} zararlı</span>
            )}
          </div>
          {dataUpdatedAt > 0 && (
            <span className="mono-numbers text-xs text-muted-foreground">
              En yeni {TRADE_HISTORY_LIMIT} kayıt · Son alım{" "}
              {new Date(dataUpdatedAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}
            </span>
          )}
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sembol</TableHead>
              <TableHead>Piyasa</TableHead>
              <TableHead>Yön</TableHead>
              <TableHead className="text-right">Giriş</TableHead>
              <TableHead className="text-right">Canlı fiyat</TableHead>
              <TableHead className="text-right">Miktar</TableHead>
              <TableHead className="text-right">Gerçekleşmiş PnL</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead className="text-right">Tarih</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-xs text-muted-foreground">
                  Yükleniyor...
                </TableCell>
              </TableRow>
            ) : null}

            {isError ? (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-xs text-loss">
                  {trades ? "İşlem listesi yenilenemedi. Son başarılı kayıtlar gösteriliyor." : "İşlem listesi yüklenemedi."}
                </TableCell>
              </TableRow>
            ) : null}

            {!isLoading && !isError && rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9}>
                  <EmptyState icon={History} title="İşlem bulunamadı" description="Seçili filtreye uygun kayıt yok." />
                </TableCell>
              </TableRow>
            ) : null}

            {rows.map((trade) => {
              const chartMarket = trade.marketType === "Kripto" ? "Kripto" : "BIST"
              return (
                <TableRow key={trade.id} className="hover:bg-raised/70">
                  <TableCell className="font-mono font-semibold text-foreground">
                    <Link
                      href={`/chart?symbol=${encodeURIComponent(trade.symbol)}&market=${chartMarket}`}
                      className="inline-flex items-center gap-1 underline-offset-4 hover:text-brand hover:underline"
                      title={`${trade.symbol} grafiğini aç`}
                    >
                      <span>{trade.symbol}</span>
                      <ArrowUpRight aria-hidden="true" className="h-3 w-3 text-muted-foreground" />
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant={trade.marketType === "BIST" ? "bist" : "crypto"}>{trade.marketType}</Badge>
                  </TableCell>
                  <TableCell>
                    <span className={cn("signal-badge", trade.direction === "BUY" ? "signal-buy" : trade.direction === "SELL" ? "signal-sell" : "text-muted-foreground")}>
                      {trade.direction === "BUY" ? "AL" : trade.direction === "SELL" ? "SAT" : "—"}
                    </span>
                  </TableCell>
                  <TableCell className="mono-numbers text-right">
                    {formatTradePrice(trade.entryPrice, trade.marketType, 4)}
                  </TableCell>
                  <TableCell className="mono-numbers text-right">
                    {formatTradePrice(trade.currentPrice, trade.marketType, 4)}
                  </TableCell>
                  <TableCell className="mono-numbers text-right">{formatMetric(trade.quantity, 4)}</TableCell>
                  <TableCell className="text-right">
                    <div className={cn("mono-numbers font-medium", metricTextClass(trade.pnl))}>
                      {trade.pnl === null ? "—" : `${trade.pnl >= 0 ? "+" : ""}${formatTradePrice(trade.pnl, trade.marketType)}`}
                    </div>
                    <div className={cn("mono-numbers text-[10px]", metricTextClass(trade.pnlPercent))}>
                      {formatMetricPercent(trade.pnlPercent, 2, true)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={trade.status === "OPEN" ? "brand" : trade.status === "CLOSED" ? "secondary" : "outline"}>
                      {trade.status === "OPEN" ? "Açık" : trade.status === "CLOSED" ? "Kapalı" : trade.status === "CANCELLED" ? "İptal" : "Bilinmiyor"}
                    </Badge>
                  </TableCell>
                  <TableCell className="mono-numbers text-right text-xs text-muted-foreground">
                    {trade.createdAt ? formatDate(trade.createdAt) : "—"}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </section>
    </PageShell>
  )
}
