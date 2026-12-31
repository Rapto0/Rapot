"use client"

import { marketDataLabel } from "@/lib/market-data-label"
import { useEffect, useMemo, useRef, useState } from "react"
import { Download, Loader2, Search, Target } from "lucide-react"

import {
  fetchStrategyInspector,
  type ApiStrategyInspector,
  type ApiStrategyInspectorTimeframe,
} from "@/lib/api/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn, getTimeAgo } from "@/lib/utils"
import { analysisSymbol } from "@/lib/ai-analysis-context"

type MarketType = "AUTO" | "BIST" | "Kripto"
type StrategyType = "COMBO" | "HUNTER"

interface StrategyInspectorPanelProps {
  selectedSymbol?: string | null
  selectedMarketType?: "BIST" | "Kripto" | null
  selectedStrategy?: StrategyType
}

const QUICK_INSPECTOR_PRESETS: readonly { symbol: string; market: "BIST" | "Kripto" }[] = [
  { symbol: "BTCUSDT", market: "Kripto" },
  { symbol: "ETHUSDT", market: "Kripto" },
  { symbol: "SOLUSDT", market: "Kripto" },
  { symbol: "THYAO", market: "BIST" },
  { symbol: "ASELS", market: "BIST" },
  { symbol: "GARAN", market: "BIST" },
]

const SUMMARY_ROWS = [
  { key: "signal", label: "Sinyal" },
  { key: "price", label: "Fiyat" },
  { key: "date", label: "Tarih" },
  { key: "active", label: "Aktif Göstergeler" },
  { key: "primary", label: "Ana Skor" },
  { key: "secondary", label: "İkinci Skor" },
  { key: "raw", label: "Ham Skor" },
] as const

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value)
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${guarded.replace(/"/g, '""')}"`
}

export function StrategyInspectorPanel({
  selectedSymbol,
  selectedMarketType,
  selectedStrategy = "HUNTER",
}: StrategyInspectorPanelProps) {
  const [symbol, setSymbol] = useState(selectedSymbol ?? "")
  const [marketType, setMarketType] = useState<MarketType>(selectedMarketType ?? "AUTO")
  const [strategy, setStrategy] = useState<StrategyType>(selectedStrategy)
  const [report, setReport] = useState<ApiStrategyInspector | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const timeframes = useMemo(() => report?.timeframes ?? [], [report])
  const indicatorRows = useMemo(
    () =>
      report?.indicator_order.map((key) => ({
        key,
        label: report.indicator_labels[key] ?? key,
      })) ?? [],
    [report]
  )

  const consensus = useMemo(() => {
    let buy = 0
    let sell = 0
    let neutral = 0
    let available = 0
    for (const tf of timeframes) {
      if (tf.available) available += 1
      const status = (tf.signal_status || "").toUpperCase()
      if (status === "AL") buy += 1
      else if (status === "SAT") sell += 1
      else neutral += 1
    }
    return { buy, sell, neutral, available }
  }, [timeframes])

  const applySelectedSymbol = () => {
    if (!selectedSymbol) return
    setSymbol(selectedSymbol)
    setMarketType(selectedMarketType ?? "AUTO")
    setStrategy(selectedStrategy)
  }

  const exportMatrixCsv = () => {
    if (!report) return
    const headers = ["Gösterge / Metrik", ...timeframes.map((tf) => `${tf.label} (${tf.code})`)]
    const lines: string[] = [headers.map(csvSafeCell).join(",")]
    lines.push(["Veri kaynağı ve zaman", ...timeframes.map(tf => marketDataLabel(tf))].map(csvSafeCell).join(","))
    for (const row of SUMMARY_ROWS) {
      const cells = timeframes.map((tf) => summaryPlainValue(row.key, tf))
      lines.push([row.label, ...cells].map(csvSafeCell).join(","))
    }
    for (const indicator of indicatorRows) {
      const cells = timeframes.map((tf) => formatValue(tf.indicators[indicator.key]))
      lines.push([indicator.label, ...cells].map(csvSafeCell).join(","))
    }
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `rapot-strateji-matrisi-${report.symbol}-${report.strategy}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const runInspection = async () => {
    if (request.current) return
    const normalizedSymbol = analysisSymbol(symbol)
    if (!normalizedSymbol) {
      setError("Geçerli bir sembol girin.")
      return
    }

    const controller = new AbortController()
    request.current = controller
    setIsLoading(true)
    setError(null)
    try {
      const data = await fetchStrategyInspector({
        symbol: normalizedSymbol,
        strategy,
        market_type: marketType,
      }, controller.signal)
      if (!controller.signal.aborted) setReport(data)
    } catch (inspectionError) {
      if (controller.signal.aborted) return
      setReport(null)
      setError(
        inspectionError instanceof Error
          ? inspectionError.message
          : "Strateji inceleme verisi alınamadı."
      )
    } finally {
      if (request.current === controller) {
        request.current = null
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }
  }

  return (
    <section className="terminal-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <div>
          <div className="flex items-center gap-2">
            <span className="label-uppercase">Strateji Laboratuvarı</span>
            <span className="rounded-sm border border-border bg-base px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              5 PERİYOT MATRİSİ
            </span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Seçtiğiniz sembolün göstergelerini beş periyotta AI maliyeti olmadan karşılaştırın. Hesaplama yalnız isteğinizle başlar; alarm veya emir oluşturmaz.
          </div>
        </div>
        {report ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={exportMatrixCsv}
          >
            <Download className="h-3.5 w-3.5" />
            Matrisi CSV indir
          </Button>
        ) : null}
      </div>

      <div className="space-y-3 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">Hızlı sembol:</span>
          {QUICK_INSPECTOR_PRESETS.map((preset) => (
            <button
              key={preset.symbol}
              type="button"
              onClick={() => {
                setSymbol(preset.symbol)
                setMarketType(preset.market)
              }}
              className={cn(
                "rounded-sm border px-2 py-0.5 text-[11px] font-medium transition-colors",
                symbol.trim().toUpperCase() === preset.symbol
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-border bg-base text-muted-foreground hover:bg-raised hover:text-foreground"
              )}
            >
              {preset.symbol}
            </button>
          ))}
        </div>

        <div className="grid gap-2 xl:grid-cols-[minmax(0,220px)_150px_160px_auto_auto]">
          <Input
            aria-label="Laboratuvar sembolü"
            value={symbol}
            maxLength={20}
            disabled={isLoading}
            onChange={(event) => setSymbol(event.target.value.toUpperCase())}
            placeholder="THYAO veya BTCUSDT"
            className="h-9 text-xs uppercase"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                void runInspection()
              }
            }}
          />

          <select
            aria-label="Laboratuvar stratejisi"
            value={strategy}
            disabled={isLoading}
            onChange={(event) => setStrategy(event.target.value as StrategyType)}
            className="h-9 rounded-sm border border-border bg-base px-2.5 text-xs text-foreground outline-none focus:border-primary"
          >
            <option value="HUNTER">HUNTER</option>
            <option value="COMBO">COMBO</option>
          </select>

          <select
            aria-label="Laboratuvar piyasası"
            value={marketType}
            disabled={isLoading}
            onChange={(event) => setMarketType(event.target.value as MarketType)}
            className="h-9 rounded-sm border border-border bg-base px-2.5 text-xs text-foreground outline-none focus:border-primary"
          >
            <option value="AUTO">AUTO</option>
            <option value="BIST">BIST</option>
            <option value="Kripto">Kripto</option>
          </select>

          <Button
            type="button"
            variant="default"
            className="h-9 text-xs"
            onClick={runInspection}
            disabled={isLoading}
            aria-busy={isLoading}
          >
            {isLoading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Search className="mr-1.5 h-3.5 w-3.5" />}
            {isLoading ? "Hesaplanıyor" : "Hesapla"}
          </Button>

          <Button
            type="button"
            variant="outline"
            className="h-9 text-xs"
            onClick={applySelectedSymbol}
            disabled={!selectedSymbol || isLoading}
          >
            <Target className="mr-1.5 h-3.5 w-3.5" />
            Seçili Sembol
          </Button>
        </div>

        <div className="grid gap-2 rounded-sm border border-border bg-base p-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <InspectorMetric
            label="Sembol"
            value={report ? `${report.symbol} (${report.market_type})` : selectedSymbol || "--"}
          />
          <InspectorMetric
            label="Strateji"
            value={report?.strategy || strategy}
          />
          <InspectorMetric
            label="Üretilen"
            value={report?.generated_at ? getTimeAgo(report.generated_at) : "--"}
          />
          <InspectorMetric
            label="Hazır Periyot"
            value={report ? `${consensus.available} / ${timeframes.length || 5}` : "0 / 5"}
          />
          <InspectorMetric
            label="Periyot Dağılımı"
            value={report ? `${consensus.buy} AL · ${consensus.sell} SAT · ${consensus.neutral} NÖTR` : "--"}
          />
        </div>

        {error ? (
          <div role="alert" className="rounded-sm border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-loss">
            {error}
          </div>
        ) : null}

        {!report && !error ? (
          <div className="rounded-sm border border-dashed border-border bg-base/60 px-3 py-8 text-center text-xs text-muted-foreground">
            Bir sembol ve strateji seçip <strong className="font-medium text-foreground">Hesapla</strong> düğmesiyle 5 periyotluk gösterge matrisini oluşturun.
          </div>
        ) : null}

        {report ? (
          <>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {timeframes.map((timeframe) => (
                <div
                  key={timeframe.code}
                  className="rounded-sm border border-border bg-base p-2.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-border/60 pb-2">
                    <div>
                      <div className="label-uppercase">{timeframe.label}</div>
                      <div className="mono-numbers mt-0.5 text-[10px] text-muted-foreground">
                        {timeframe.code}
                      </div>
                    </div>
                    <span className={signalBadgeClass(timeframe.signal_status)}>
                      {timeframe.signal_status}
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Fiyat</span>
                      <span className="mono-numbers text-foreground">
                        {formatValue(timeframe.price)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Tarih</span>
                      <span className="mono-numbers text-muted-foreground">{timeframe.date || "--"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Aktif</span>
                      <span className="mono-numbers text-foreground">
                        {timeframe.active_indicators || "--"}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 break-words text-[11px] text-muted-foreground">{marketDataLabel(timeframe)}</p>
                  {!timeframe.available && timeframe.reason ? (
                    <div className="mt-2 rounded-sm border border-border bg-surface px-2 py-1 text-[10px] text-muted-foreground">
                      {timeframe.reason}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="overflow-auto rounded-sm border border-border bg-base">
              <table className="w-full min-w-[960px] text-[11px]">
                <thead className="sticky top-0 z-10 bg-surface">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                      İndikatör
                    </th>
                    {timeframes.map((timeframe) => (
                      <th
                        key={timeframe.code}
                        className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"
                      >
                        {timeframe.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {SUMMARY_ROWS.map((row) => (
                    <tr
                      key={row.key}
                      className="border-b border-border/50 bg-surface/30 transition-colors hover:bg-raised/50"
                    >
                      <td className="px-3 py-2 font-medium text-foreground">
                        {row.label}
                      </td>
                      {timeframes.map((timeframe) => (
                        <td
                          key={`${row.key}:${timeframe.code}`}
                          className="px-3 py-2 text-right"
                        >
                          {renderSummaryValue(row.key, timeframe)}
                        </td>
                      ))}
                    </tr>
                  ))}

                  {indicatorRows.map((indicator) => (
                    <tr
                      key={indicator.key}
                      className="border-b border-border/40 transition-colors last:border-b-0 hover:bg-raised/40"
                    >
                      <td className="px-3 py-1.5 text-foreground">{indicator.label}</td>
                      {timeframes.map((timeframe) => (
                        <td
                          key={`${indicator.key}:${timeframe.code}`}
                          className="px-3 py-1.5 text-right"
                        >
                          <span className="mono-numbers text-muted-foreground">
                            {formatValue(timeframe.indicators[indicator.key])}
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </section>
  )
}

function InspectorMetric({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="rounded-sm border border-border bg-surface px-2.5 py-1.5">
      <div className="label-uppercase">{label}</div>
      <div className="mono-numbers mt-1 truncate text-xs font-semibold text-foreground">{value}</div>
    </div>
  )
}

function summaryPlainValue(
  key: (typeof SUMMARY_ROWS)[number]["key"],
  timeframe: ApiStrategyInspectorTimeframe
): string {
  if (key === "signal") return timeframe.signal_status || "--"
  if (!timeframe.available) return timeframe.reason || "--"
  switch (key) {
    case "price":
      return formatValue(timeframe.price)
    case "date":
      return timeframe.date || "--"
    case "active":
      return timeframe.active_indicators || "--"
    case "primary":
      return timeframe.primary_score || "--"
    case "secondary":
      return timeframe.secondary_score || "--"
    case "raw":
      return timeframe.raw_score || "--"
  }
}

function renderSummaryValue(
  key: (typeof SUMMARY_ROWS)[number]["key"],
  timeframe: ApiStrategyInspectorTimeframe
) {
  if (key === "signal") {
    return <span className={signalBadgeClass(timeframe.signal_status)}>{timeframe.signal_status}</span>
  }

  if (!timeframe.available) {
    return (
      <span className="mono-numbers text-muted-foreground">
        {timeframe.reason || "--"}
      </span>
    )
  }

  switch (key) {
    case "price":
      return <span className="mono-numbers text-foreground">{formatValue(timeframe.price)}</span>
    case "date":
      return <span className="mono-numbers text-muted-foreground">{timeframe.date || "--"}</span>
    case "active":
      return (
        <span className="mono-numbers text-muted-foreground">
          {timeframe.active_indicators || "--"}
        </span>
      )
    case "primary":
      return (
        <span className="mono-numbers font-medium text-foreground">
          {timeframe.primary_score || "--"}
        </span>
      )
    case "secondary":
      return (
        <span className="mono-numbers text-muted-foreground">
          {timeframe.secondary_score || "--"}
        </span>
      )
    case "raw":
      return (
        <span className="mono-numbers text-muted-foreground">
          {timeframe.raw_score || "--"}
        </span>
      )
  }
}

function signalBadgeClass(signalStatus: string) {
  return cn(
    "signal-badge",
    signalStatus === "AL"
      ? "signal-buy"
      : signalStatus === "SAT"
        ? "signal-sell"
        : "signal-neutral"
  )
}

function formatValue(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "--"
  if (typeof value === "number") {
    return value.toLocaleString("tr-TR", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 4,
    })
  }
  return String(value)
}
