"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  BellPlus,
  Brain,
  Check,
  Copy,
  Download,
  LineChart,
  Loader2,
  RefreshCw,
} from "lucide-react"

import {
  fetchAIAnalysis,
  type ApiStrategyInspectorTimeframe,
  type StructuredAIAnalysisResponse,
} from "@/lib/api/client"
import { useRecentAnalyses, type AIAnalysis } from "@/lib/hooks/use-analyses"
import { StrategyInspectorPanel } from "@/components/indicators/strategy-inspector-panel"
import { PageShell } from "@/components/ui/page-shell"
import { KpiRibbon } from "@/components/ui/kpi-ribbon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn, getTimeAgo } from "@/lib/utils"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import { ApiError } from "@/lib/api/core"

type MarketType = "AUTO" | "BIST" | "Kripto"
type StrategyType = "COMBO" | "HUNTER"
type TimeframeType = "ALL" | "1D" | "1W" | "2W" | "3W" | "1M"
type ArchiveFilter = "ALL" | "PROFIT" | "LOSS" | "NEUTRAL"

const QUICK_AI_PRESETS: readonly { symbol: string; market: "BIST" | "Kripto" }[] = [
  { symbol: "BTCUSDT", market: "Kripto" },
  { symbol: "ETHUSDT", market: "Kripto" },
  { symbol: "SOLUSDT", market: "Kripto" },
  { symbol: "THYAO", market: "BIST" },
  { symbol: "ASELS", market: "BIST" },
  { symbol: "GARAN", market: "BIST" },
]

export function AITerminal() {
  const { allowed, sessionKey } = usePrivateMarket()
  if (!allowed) {
    return (
      <PageShell
        label="Yapay Zekâ ve Strateji"
        title="Manuel AI Yorum Motoru"
        description="İstek üzerine sembol bazlı teknik-haber sentezi ve 5 periyotluk gösterge laboratuvarı."
      >
        <section className="terminal-panel space-y-3 p-5">
          <h2 className="text-sm font-semibold text-foreground">Yönetici oturumu gerekli</h2>
          <p className="text-xs leading-5 text-muted-foreground">
            Manuel AI analizleri ve geçmiş analiz arşivi yalnız yönetici oturumunda açılır. Otomatik model çağrısı yapılmaz.
          </p>
          <Link href="/login?next=%2Fai" className="inline-flex min-h-10 items-center text-xs font-medium text-primary underline underline-offset-4">
            Giriş yap
          </Link>
        </section>
      </PageShell>
    )
  }
  return <ManualAITerminal key={sessionKey} />
}

function ManualAITerminal() {
  const { allowed } = usePrivateMarket()
  const [symbol, setSymbol] = useState("")
  const [marketType, setMarketType] = useState<MarketType>("AUTO")
  const [strategy, setStrategy] = useState<StrategyType>("HUNTER")
  const [timeframe, setTimeframe] = useState<TimeframeType>("ALL")
  const [result, setResult] = useState<StructuredAIAnalysisResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [copiedReport, setCopiedReport] = useState(false)
  const [archiveSearch, setArchiveSearch] = useState("")
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>("ALL")
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const recentAnalysesQuery = useRecentAnalyses(24)

  const recent = useMemo(
    () => (recentAnalysesQuery.data ?? []).filter((analysis) => analysis.signalId === null),
    [recentAnalysesQuery.data]
  )

  const filteredArchive = useMemo(() => {
    const q = archiveSearch.trim().toLocaleLowerCase("tr-TR")
    return recent.filter((analysis) => {
      const tone = toneFromLabel(analysis.sentimentLabel)
      if (archiveFilter === "PROFIT" && tone !== "profit") return false
      if (archiveFilter === "LOSS" && tone !== "loss") return false
      if (archiveFilter === "NEUTRAL" && tone !== "neutral") return false
      if (q) {
        const hay = `${analysis.symbol} ${analysis.scenarioName || ""} ${analysis.model || ""} ${analysis.sentimentLabel || ""}`.toLocaleLowerCase("tr-TR")
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [archiveFilter, archiveSearch, recent])

  const averageConfidence = useMemo(() => {
    const scores = recent
      .map((analysis) => analysis.confidenceScore)
      .filter((value): value is number => typeof value === "number")
    if (scores.length === 0) return "—"
    return `${Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length)} / 100`
  }, [recent])

  const refreshPageData = () => recentAnalysesQuery.refetch()

  const runAnalysis = async () => {
    const normalizedSymbol = symbol.trim().toUpperCase()
    if (!allowed || request.current) return
    if (!normalizedSymbol) {
      setError("Sembol girin.")
      return
    }

    const controller = new AbortController()
    request.current = controller
    setIsLoading(true)
    setError(null)
    setNotice(null)
    try {
      const analysis = await fetchAIAnalysis(
        {
          symbol: normalizedSymbol,
          market_type: marketType,
          strategy,
          timeframe,
        },
        controller.signal
      )
      if (request.current === controller && !controller.signal.aborted) {
        const modelError = analysis.structured_analysis.error_code
        if (modelError) {
          setError(
            modelError === "timeout"
              ? "AI modeli zamanında yanıt vermedi."
              : "AI modeli kullanılabilir bir sonuç üretemedi."
          )
        } else {
          setResult(analysis)
          void recentAnalysesQuery.refetch()
        }
      }
    } catch (analysisError) {
      if (request.current === controller && !controller.signal.aborted) {
        const message =
          analysisError instanceof Error ? analysisError.message : "AI analizi alınamadı."
        if (analysisError instanceof ApiError && analysisError.status === 408)
          setError("Analiz isteği zaman aşımına uğradı.")
        else if (analysisError instanceof ApiError && analysisError.status === 400)
          setError(`Teknik veri veya istek doğrulanamadı. ${message}`)
        else setError(message)
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }
  }

  const cancelAnalysis = () => {
    request.current?.abort()
    request.current = null
    setIsLoading(false)
    setNotice("Analiz sonucunu bekleme iptal edildi.")
  }

  const loadAnalysisContext = (analysis: AIAnalysis) => {
    setSymbol(analysis.symbol)
    setMarketType(analysis.marketType)
    setStrategy(resolveAnalysisStrategy(analysis.scenarioName))
    setTimeframe("ALL")
  }

  const copyMarkdownReport = async () => {
    if (!result) return
    const s = result.structured_analysis
    const md = [
      `# Rapot AI Analiz Raporu — ${result.symbol} (${result.market_type})`,
      `- **Strateji / Periyot:** ${result.strategy} · ${timeframeLabel(result.timeframe)}`,
      `- **Görünüm:** ${s.sentiment_label} · **Güven:** ${s.confidence_score}/100 · **Risk:** ${s.risk_level}`,
      `- **Model:** ${s.provider || "--"} / ${s.model || "--"}`,
      `- **Tarih:** ${new Date(result.updated_at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}`,
      "",
      "## Değerlendirme",
      s.explanation,
      "",
      "## Özet Maddeler",
      ...s.summary.map((item) => `- ${item}`),
      "",
      "## Kritik Seviyeler",
      `- **Destek:** ${s.key_levels.support.join(", ") || "--"}`,
      `- **Direnç:** ${s.key_levels.resistance.join(", ") || "--"}`,
    ].join("\n")
    try {
      await navigator.clipboard.writeText(md)
      setCopiedReport(true)
      setTimeout(() => setCopiedReport(false), 2000)
    } catch {
      setNotice("Panoya kopyalama tarayıcı tarafından engellendi; JSON indir seçeneğini kullanabilirsiniz.")
    }
  }

  const exportJsonReport = () => {
    if (!result) return
    const blob = new Blob([JSON.stringify(result, null, 2)], {
      type: "application/json;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `rapot-ai-${result.symbol}-${result.strategy}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const structured = result?.structured_analysis ?? null
  const inspectionRows = result?.inspection.timeframes ?? []
  const isRefreshing = recentAnalysesQuery.isFetching
  const confidencePct = Math.max(0, Math.min(100, structured?.confidence_score ?? 0))
  const resolvedChartMarket =
    (result?.market_type ?? marketType) === "Kripto" ? "Kripto" : "BIST"

  return (
    <PageShell
      label="Yapay Zekâ ve Strateji"
      title="Manuel AI Yorum ve Gösterge Laboratuvarı"
      description="Bir sembol, gösterge ve periyot seçerek yapılandırılmış teknik-haber analizi başlatın. Analiz yalnız sizin isteğinizle çalışır; alarm veya emir oluşturmaz."
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={refreshPageData}
          disabled={isRefreshing}
          aria-busy={isRefreshing}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
          Veri tazele
        </Button>
      }
    >
      <KpiRibbon
        items={[
          { label: "Seçili Sembol", value: symbol.trim().toUpperCase() || "—" },
          { label: "Manuel AI Kaydı", value: `${recent.length}` },
          {
            label: "Ortalama Güven",
            value: averageConfidence,
            tone: recent.length > 0 ? "profit" : "neutral",
          },
          { label: "Aktif Strateji", value: `${strategy} · ${timeframeLabel(timeframe)}` },
        ]}
      />

      <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-3">
          <section className="terminal-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="label-uppercase">Analiz Komut Satırı</span>
                <span className="rounded-sm border border-border bg-base px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  İSTEK ÜZERİNE ÇALIŞIR
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {QUICK_AI_PRESETS.map((preset) => (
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
            </div>

            <div className="grid gap-2 p-3.5 lg:grid-cols-[minmax(0,1fr)_130px_130px_150px_auto]">
              <Input
                aria-label="Analiz sembolü"
                value={symbol}
                onChange={(event) => setSymbol(event.target.value.toUpperCase())}
                placeholder="THYAO veya BTCUSDT"
                className="min-h-10 text-base uppercase sm:text-xs"
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    void runAnalysis()
                  }
                }}
              />

              <select
                aria-label="Gösterge"
                value={strategy}
                onChange={(event) => setStrategy(event.target.value as StrategyType)}
                className="min-h-10 rounded-sm border border-border bg-base px-2.5 text-base text-foreground outline-none focus:border-primary sm:text-xs"
              >
                <option value="HUNTER">HUNTER</option>
                <option value="COMBO">COMBO</option>
              </select>

              <select
                aria-label="Piyasa"
                value={marketType}
                onChange={(event) => setMarketType(event.target.value as MarketType)}
                className="min-h-10 rounded-sm border border-border bg-base px-2.5 text-base text-foreground outline-none focus:border-primary sm:text-xs"
              >
                <option value="AUTO">AUTO</option>
                <option value="BIST">BIST</option>
                <option value="Kripto">Kripto</option>
              </select>

              <select
                aria-label="Periyot"
                value={timeframe}
                onChange={(event) => setTimeframe(event.target.value as TimeframeType)}
                className="min-h-10 rounded-sm border border-border bg-base px-2.5 text-base text-foreground outline-none focus:border-primary sm:text-xs"
              >
                <option value="ALL">Tüm Periyotlar</option>
                <option value="1D">1 Günlük</option>
                <option value="1W">1 Haftalık</option>
                <option value="2W">2 Haftalık</option>
                <option value="3W">3 Haftalık</option>
                <option value="1M">1 Aylık</option>
              </select>

              <Button
                type="button"
                variant="default"
                className="min-h-10 text-xs"
                onClick={runAnalysis}
                disabled={isLoading || !allowed}
                aria-busy={isLoading}
              >
                {isLoading ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Brain className="mr-1.5 h-3.5 w-3.5" />
                )}
                {isLoading ? "Yorumlanıyor" : "AI Yorumla"}
              </Button>
            </div>
          </section>

          {isLoading ? (
            <div
              role="status"
              className="terminal-panel flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
            >
              <p className="text-foreground">
                {result
                  ? "Yeni analiz hazırlanıyor. Önceki sonuç aşağıda korunuyor."
                  : "Teknik gösterge matrisi ve AI model yanıtı bekleniyor…"}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={cancelAnalysis}>
                Beklemeyi iptal et
              </Button>
            </div>
          ) : null}

          {notice ? (
            <p role="status" className="rounded-sm border border-border bg-surface px-3.5 py-2 text-xs text-muted-foreground">
              {notice}
            </p>
          ) : null}

          {error ? (
            <section
              role="alert"
              className="rounded-sm border border-loss/40 bg-loss/10 px-3.5 py-3 text-xs text-loss"
            >
              {error}
              {result ? " Önceki analiz aşağıda gösteriliyor." : null}
            </section>
          ) : null}

          {!result && !error && !isLoading ? (
            <section className="terminal-panel border-dashed px-5 py-10">
              <div className="label-uppercase">Analiz Hazır</div>
              <div className="mt-2 max-w-2xl text-xs leading-6 text-muted-foreground">
                Yukarıdan hızlı bir sembol seçin veya kodu yazın, strateji (<strong className="text-foreground">HUNTER</strong> / <strong className="text-foreground">COMBO</strong>) ve periyodu belirleyip <strong className="text-foreground">AI Yorumla</strong> düğmesine basın. Model çağrısı yapmadan yalnız teknik puanları görmek için sayfa altındaki <strong className="text-foreground">Strateji Laboratuvarı</strong> bölümünü kullanabilirsiniz.
              </div>
            </section>
          ) : null}

          {result && structured ? (
            <>
              <section className="grid gap-3 xl:grid-cols-[minmax(0,1.45fr)_320px]">
                <div className="terminal-panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="label-uppercase">AI Sentez Raporu</span>
                        <span className="mono-numbers rounded-sm border border-border bg-base px-2 py-0.5 text-xs font-semibold text-foreground">
                          {result.symbol} · {result.market_type}
                        </span>
                        <span
                          className={cn(
                            "signal-badge",
                            toneClass(toneFromLabel(structured.sentiment_label))
                          )}
                        >
                          {structured.sentiment_label}
                        </span>
                        <span className="rounded-sm border border-border bg-base px-2 py-0.5 text-[11px] text-muted-foreground">
                          Risk: <strong className="text-foreground">{structured.risk_level}</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="text-[11px] text-muted-foreground">Güven Skoru</span>
                        <div className="h-2 w-36 overflow-hidden rounded-full bg-base">
                          <div
                            className={cn(
                              "h-full transition-all",
                              confidencePct >= 70
                                ? "bg-profit"
                                : confidencePct >= 45
                                  ? "bg-warning"
                                  : "bg-loss"
                            )}
                            style={{ width: `${confidencePct}%` }}
                          />
                        </div>
                        <span className="mono-numbers text-xs font-semibold text-foreground">
                          {structured.confidence_score} / 100
                        </span>
                      </div>
                    </div>

                    <div className="text-right text-[11px] text-muted-foreground">
                      <div className="font-medium text-foreground">
                        {result.strategy} · {timeframeLabel(result.timeframe)}
                      </div>
                      <div className="mono-numbers mt-0.5">
                        {new Date(result.updated_at).toLocaleString("tr-TR", {
                          timeZone: "Europe/Istanbul",
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-border/60 pb-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => void copyMarkdownReport()}
                    >
                      {copiedReport ? (
                        <Check className="h-3.5 w-3.5 text-profit" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedReport ? "Rapor kopyalandı" : "Raporu kopyala (MD)"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={exportJsonReport}
                    >
                      <Download className="h-3.5 w-3.5" />
                      JSON indir
                    </Button>
                    <Link
                      href={`/chart?symbol=${encodeURIComponent(result.symbol)}&market=${resolvedChartMarket}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-base px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-raised"
                    >
                      <LineChart className="h-3.5 w-3.5 text-primary" />
                      Grafikte aç
                    </Link>
                    <Link
                      href={`/alarms?action=new&symbol=${encodeURIComponent(result.symbol)}&market=${resolvedChartMarket}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-base px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-raised"
                    >
                      <BellPlus className="h-3.5 w-3.5 text-primary" />
                      Alarm kur
                    </Link>
                  </div>

                  <div className="mt-4 max-w-4xl text-sm leading-7 text-foreground">
                    {structured.explanation}
                  </div>

                  {structured.summary.length > 0 ? (
                    <div className="mt-4 grid gap-2">
                      {structured.summary.map((item, index) => (
                        <div
                          key={`${item}:${index}`}
                          className="flex items-start gap-2 rounded-sm border border-border/70 bg-base px-3 py-2 text-xs text-foreground"
                        >
                          <span className="mono-numbers mt-0.5 text-[10px] font-semibold text-primary">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-3">
                  <section className="terminal-panel p-3.5">
                    <div className="label-uppercase">Model Telemetrisi</div>
                    <div className="mt-3 grid gap-1.5">
                      <MetricRow label="Sağlayıcı" value={structured.provider || "--"} />
                      <MetricRow label="Model" value={structured.model || "--"} />
                      <MetricRow label="Prompt Sürümü" value={structured.prompt_version || "--"} />
                      <MetricRow
                        label="Teknik Görünüm"
                        value={`${structured.technical_view.bias} / ${structured.technical_view.strength}`}
                      />
                      <MetricRow
                        label="Haber Görünümü"
                        value={`${structured.news_view.bias} / ${structured.news_view.strength}`}
                      />
                      <MetricRow
                        label="İncelenen Başlık"
                        value={`${structured.news_view.headline_count}`}
                      />
                    </div>
                  </section>

                  <section className="terminal-panel p-3.5">
                    <div className="label-uppercase">Kritik Seviye Matrisi</div>
                    <div className="mt-3 grid gap-2 lg:grid-cols-2 xl:grid-cols-1">
                      <LevelCluster
                        title="Destek Bölgeleri"
                        values={structured.key_levels.support}
                        tone="profit"
                      />
                      <LevelCluster
                        title="Direnç Bölgeleri"
                        values={structured.key_levels.resistance}
                        tone="loss"
                      />
                    </div>
                  </section>
                </div>
              </section>

              <section className="terminal-panel">
                <div className="border-b border-border px-3.5 py-2.5">
                  <span className="label-uppercase">Çoklu Periyot Özeti</span>
                </div>
                <div className="grid gap-px bg-border/50 md:grid-cols-2 xl:grid-cols-5">
                  {inspectionRows.map((timeframeRow) => (
                    <TimeframeMatrixCard key={timeframeRow.code} timeframe={timeframeRow} />
                  ))}
                </div>
              </section>
            </>
          ) : null}
        </div>

        <aside className="flex min-h-0 flex-col gap-3">
          <section className="terminal-panel flex min-h-0 flex-1 flex-col">
            <div className="space-y-2 border-b border-border px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="label-uppercase">Manuel analizler</span>
                <span className="mono-numbers text-[11px] text-muted-foreground">
                  {filteredArchive.length} / {recent.length}
                </span>
              </div>
              <Input
                type="search"
                aria-label="Analiz geçmişinde ara"
                placeholder="Sembol veya model ara…"
                value={archiveSearch}
                onChange={(event) => setArchiveSearch(event.target.value)}
                className="h-8 text-xs"
              />
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { value: "ALL", label: "Tümü" },
                    { value: "PROFIT", label: "AL" },
                    { value: "LOSS", label: "SAT" },
                    { value: "NEUTRAL", label: "NÖTR" },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.value}
                    type="button"
                    aria-pressed={archiveFilter === chip.value}
                    onClick={() => setArchiveFilter(chip.value)}
                    className={cn(
                      "rounded-sm border px-2 py-0.5 text-[10px] font-medium transition-colors",
                      archiveFilter === chip.value
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border bg-base text-muted-foreground hover:bg-raised"
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[480px] overflow-auto">
              {recentAnalysesQuery.isError ? (
                <p role="alert" className="px-3.5 py-2.5 text-xs text-loss">
                  Analiz geçmişi yenilenemedi.
                </p>
              ) : null}
              {recentAnalysesQuery.isLoading ? (
                <div className="px-3.5 py-8 text-center text-xs text-muted-foreground">
                  Yükleniyor…
                </div>
              ) : filteredArchive.length === 0 && !recentAnalysesQuery.isError ? (
                <div className="px-3.5 py-8 text-center text-xs text-muted-foreground">
                  {recent.length === 0
                    ? "Henüz manuel analiz kaydı yok."
                    : "Filtreye uyan analiz kaydı bulunamadı."}
                </div>
              ) : (
                filteredArchive.map((analysis) => (
                  <button
                    key={analysis.id}
                    type="button"
                    onClick={() => loadAnalysisContext(analysis)}
                    className="block w-full border-b border-border/50 px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-raised"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">
                          {analysis.symbol}{" "}
                          <span className="font-normal text-muted-foreground">
                            · {analysis.scenarioName || analysis.marketType}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                          {analysis.model || "--"}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "signal-badge",
                          toneClass(toneFromLabel(analysis.sentimentLabel))
                        )}
                      >
                        {analysis.sentimentLabel || "--"}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                      <span className="mono-numbers">
                        Güven {analysis.confidenceScore ?? "--"}
                      </span>
                      <span>{getTimeAgo(analysis.createdAt)}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>
        </aside>
      </section>

      <details className="terminal-panel p-3.5">
        <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-[0.06em] text-foreground">
          Göstergeleri AI olmadan incele (5 Periyot Strateji Laboratuvarı)
        </summary>
        <div className="mt-3">
          <StrategyInspectorPanel
            selectedSymbol={symbol}
            selectedMarketType={marketType === "AUTO" ? null : marketType}
          />
        </div>
      </details>
    </PageShell>
  )
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-sm border border-border/60 bg-base px-2.5 py-1.5 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="mono-numbers text-right font-medium text-foreground">{value}</span>
    </div>
  )
}

function LevelCluster({
  title,
  values,
  tone,
}: {
  title: string
  values: string[]
  tone: "profit" | "loss"
}) {
  return (
    <div className="rounded-sm border border-border/60 bg-base p-2.5">
      <div className="label-uppercase">{title}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(values.length > 0 ? values : ["--"]).map((value) => (
          <span
            key={`${title}:${value}`}
            className={cn(
              "signal-badge mono-numbers",
              tone === "profit" ? "signal-buy" : "signal-sell"
            )}
          >
            {value}
          </span>
        ))}
      </div>
    </div>
  )
}

function TimeframeMatrixCard({ timeframe }: { timeframe: ApiStrategyInspectorTimeframe }) {
  return (
    <div className="bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="label-uppercase">{timeframe.label}</div>
          <div className="mono-numbers mt-0.5 text-[10px] text-muted-foreground">
            {timeframe.code}
          </div>
        </div>
        <span className={cn("signal-badge", toneClass(toneFromLabel(timeframe.signal_status)))}>
          {timeframe.signal_status}
        </span>
      </div>
      <div className="mt-3 grid gap-1 text-[11px]">
        <MatrixRow label="Fiyat" value={formatTimeframePrice(timeframe.price)} />
        <MatrixRow label="Tarih" value={timeframe.date || "--"} />
        <MatrixRow label={timeframe.primary_score_label} value={timeframe.primary_score || "--"} />
        <MatrixRow
          label={timeframe.secondary_score_label}
          value={timeframe.secondary_score || "--"}
        />
        <MatrixRow label="Aktif" value={timeframe.active_indicators || "--"} />
      </div>
    </div>
  )
}

function MatrixRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border/40 py-1 last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="mono-numbers text-right text-foreground">{value}</span>
    </div>
  )
}

function timeframeLabel(value: string) {
  switch (value) {
    case "ALL":
      return "Tüm Periyotlar"
    case "1D":
      return "1 Günlük"
    case "1W":
    case "W-FRI":
      return "1 Haftalık"
    case "2W":
    case "2W-FRI":
      return "2 Haftalık"
    case "3W":
    case "3W-FRI":
      return "3 Haftalık"
    case "1M":
    case "ME":
      return "1 Aylık"
    default:
      return value
  }
}

function toneFromLabel(value: string | null | undefined): "profit" | "loss" | "neutral" {
  const normalized = (value || "").toUpperCase()
  if (normalized.includes("AL")) return "profit"
  if (normalized.includes("SAT")) return "loss"
  return "neutral"
}

function toneClass(tone: "profit" | "loss" | "neutral") {
  if (tone === "profit") return "signal-buy"
  if (tone === "loss") return "signal-sell"
  return "signal-neutral"
}

function resolveAnalysisStrategy(value: string) {
  return value.toUpperCase().includes("HUNTER") ? "HUNTER" : "COMBO"
}

function formatTimeframePrice(value: number | string | null): string {
  if (value === null || value === "") return "--"
  if (typeof value === "number") {
    return value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  }
  return String(value)
}
