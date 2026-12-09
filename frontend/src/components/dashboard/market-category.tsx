import Link from "next/link"
import { RefreshCw, AlertCircle, ArrowUpRight, Clock } from "lucide-react"
import { finiteNumber, isFeedStale, receivedAge, type FeedNotice } from "@/lib/market-feed"
import { cn } from "@/lib/utils"
import type { MarketSourceMetadata } from "@/lib/api/types"
import { bistSessionLabel } from "@/lib/bist-session"

export interface MarketRow extends MarketSourceMetadata {
  key: string
  label: string
  value?: number
  change?: number
  receivedAt?: number
  live?: boolean
  chartHref?: string
}

export function MarketCategoryPanel({
  id,
  label,
  description,
  rows,
  notice,
  now,
  receivedAt,
  onRefresh,
  refreshing,
  streaming,
  delayedMode = false,
  onEnableDelayed,
}: {
  id: string
  label: string
  description: string
  rows: MarketRow[]
  notice: FeedNotice
  now: number
  receivedAt?: number
  onRefresh: () => void
  refreshing: boolean
  streaming: boolean
  delayedMode?: boolean
  onEnableDelayed?: () => void
}) {
  const available = rows.filter((row) => finiteNumber(row.value)).length
  const topAccent =
    id === "crypto"
      ? "border-t-2 border-t-cyan-500/70"
      : id === "bist"
        ? "border-t-2 border-t-amber-500/70"
        : "border-t-2 border-t-brand/60"

  return (
    <article aria-labelledby={`${id}-heading`} className={cn("min-w-0 rounded-sm border border-border bg-surface p-3.5", topAccent)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={`${id}-heading`} className="label-uppercase text-foreground">{label}</h2>
            {streaming ? (
              <span className="inline-flex items-center gap-1 rounded-sm border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-cyan-300">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                Canlı Akış
              </span>
            ) : delayedMode ? (
              <span className="inline-flex items-center gap-1 rounded-sm border border-amber-500/35 bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-300">
                <Clock aria-hidden="true" className="h-2.5 w-2.5" />
                Gecikmeli günlük veri
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">{description}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {id === "bist" ? bistSessionLabel(now) : streaming ? "Spot piyasa · 7/24" : "İşlem saatleri ürüne göre değişir"}
          </p>
        </div>
        <span className="mono-numbers rounded-sm border border-border bg-base px-2 py-0.5 text-[10px] text-muted-foreground">
          {available}/{rows.length} fiyat
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="min-w-0 flex-1">
          <p role="status" className={cn("flex items-center gap-1.5 text-xs font-medium", notice.warning ? "text-amber-400" : "text-muted-foreground")}>
            {notice.warning && <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
            {notice.label}
          </p>
          {!streaming && receivedAt ? (
            <p className="mt-1 text-[10px] text-muted-foreground">Son başarılı yanıt: {receivedAge(receivedAt, now)}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {!streaming && !delayedMode && available === 0 && onEnableDelayed ? (
            <button
              type="button"
              onClick={onEnableDelayed}
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-sm border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/20"
            >
              Gecikmeli günlük veriyi aç
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label={`${label}: ${streaming ? "bağlantıyı yenile" : "verileri yenile"}`}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-sm border border-border bg-base/80 px-3 text-xs transition-colors hover:border-border-strong hover:bg-raised disabled:cursor-wait disabled:opacity-50"
          >
            <RefreshCw aria-hidden="true" className={cn("h-3.5 w-3.5", refreshing && "animate-spin motion-reduce:animate-none")} />
            {refreshing ? "Yenileniyor" : "Yenile"}
          </button>
        </div>
      </div>

      <p className="mt-2 min-h-8 text-[11px] leading-relaxed text-muted-foreground">
        {delayedMode && !streaming
          ? `Gecikmeli günlük veri (yfinance) gösteriliyor — canlı borsa akışı değildir. ${notice.description}`
          : notice.description}
      </p>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {rows.map((row) => (
          <MarketStrip
            key={row.key}
            row={row}
            now={now}
            streaming={streaming}
            delayedMode={delayedMode && !streaming}
            loading={notice.loading && !notice.warning}
          />
        ))}
      </div>
    </article>
  )
}

export function MarketStrip({
  row,
  now,
  streaming,
  loading,
  delayedMode = false,
}: {
  row: MarketRow
  now: number
  streaming: boolean
  loading: boolean
  delayedMode?: boolean
}) {
  const hasValue = finiteNumber(row.value)
  const hasChange = hasValue && finiteNumber(row.change)
  const stale = streaming && isFeedStale(row.receivedAt, now)
  const value = row.value ?? 0
  const change = row.change ?? 0
  const formattedValue = !hasValue ? "—" : value.toLocaleString("tr-TR", {
    minimumFractionDigits: Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 1 ? 2 : 4,
    maximumFractionDigits: Math.abs(value) >= 1 ? 2 : 4,
  })
  return (
    <div className="group min-w-0 rounded-sm border border-border bg-base px-3 py-2.5 transition-colors hover:border-border-strong">
      <div className="mb-1 flex items-start justify-between gap-1.5">
        <h3 className="label-uppercase break-words text-muted-foreground group-hover:text-foreground">{row.label}</h3>
        {row.chartHref ? (
          <Link
            href={row.chartHref}
            aria-label={`${row.label} grafiğini aç`}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-sm border border-border/80 bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:border-brand/50 hover:text-foreground"
          >
            <span>Grafik</span>
            <ArrowUpRight aria-hidden="true" className="h-2.5 w-2.5" />
          </Link>
        ) : null}
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-1.5">
        <div className="mono-numbers break-words text-[16px] font-semibold tracking-[-0.02em] text-foreground sm:text-lg">
          {formattedValue}
        </div>
        <div
          className={cn(
            "mono-numbers rounded-sm px-1.5 py-0.5 text-xs font-medium",
            hasChange && change !== 0
              ? change > 0
                ? "bg-profit/12 text-profit"
                : "bg-loss/12 text-loss"
              : "text-muted-foreground"
          )}
        >
          {hasChange ? `${change > 0 ? "+" : ""}${change.toFixed(2)}%` : "—"}
        </div>
      </div>
      {!hasValue ? (
        <p className="mt-2 text-[10px] text-muted-foreground">{loading ? "Veri bekleniyor" : "Veri yok"}</p>
      ) : streaming ? (
        <p className={cn("mt-2 text-[10px]", stale ? "text-amber-400" : "text-muted-foreground")}>
          {row.live === false ? "Son kayıt · " : stale ? "Akış gecikti · " : "Son alım: "}{receivedAge(row.receivedAt, now)}
        </p>
      ) : delayedMode ? (
        <p className="mt-2 text-[10px] text-amber-300/90">Gecikmeli günlük veri</p>
      ) : null}
      {row.source && <p className="mt-1.5 text-[10px] text-muted-foreground">{row.source}</p>}
      {row.message && row.state !== "ok" && <p className="mt-1 text-[10px] text-amber-400">{row.message}</p>}
      {row.provider_time && <p className="mt-1 text-[10px] text-muted-foreground">Sağlayıcı: {new Date(row.provider_time).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>}
    </div>
  )
}
