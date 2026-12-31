"use client"

import { marketDataLabel } from "@/lib/market-data-label"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { Brain, Loader2, RefreshCw } from "lucide-react"

import {
  fetchAIAnalysis, fetchAnalysis,
  type ApiAIAnalysisDetail,
  type ApiStrategyInspectorTimeframe,
  type StructuredAIAnalysisResponse,
} from "@/lib/api/client"
import { useRecentAnalyses } from "@/lib/hooks/use-analyses"
import { StrategyInspectorPanel } from "@/components/indicators/strategy-inspector-panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn, getTimeAgo } from "@/lib/utils"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import { ApiError } from "@/lib/api/core"
import { analysisHref, analysisSymbol, archivedAnalysisContext, DEFAULT_ANALYSIS_CONTEXT, resolveAnalysisContext, type AnalysisContext } from "@/lib/ai-analysis-context"

type DisplayedAnalysis = { kind: "manual"; report: StructuredAIAnalysisResponse } | { kind: "archive"; report: ApiAIAnalysisDetail }
const quickSymbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "THYAO", "ASELS", "GARAN"] as const
type PendingAnalysis = { kind: "manual" | "archive"; controller: AbortController }

export function AITerminal({ initialContext = DEFAULT_ANALYSIS_CONTEXT }: { initialContext?: AnalysisContext } = {}) {
  const { allowed, sessionKey } = usePrivateMarket()
  const href = analysisHref(initialContext)
  if (!allowed) return <section className="m-4 space-y-3 border border-border bg-surface p-4"><h1 className="text-xl font-semibold text-foreground">Manuel AI analizi</h1><p className="text-sm text-muted-foreground">Bu ekran yönetici oturumu gerektirir.</p><Link href={`/login?${new URLSearchParams({ next: href })}`} className="text-sm text-primary underline">Giriş yap</Link></section>
  return <ManualAITerminal key={`${sessionKey}:${href}`} initialContext={initialContext} />
}

function ManualAITerminal({ initialContext = DEFAULT_ANALYSIS_CONTEXT }: { initialContext?: AnalysisContext } = {}) {
  const { allowed } = usePrivateMarket()
  const [archiveQuery, setArchiveQuery] = useState("")
  const [archiveTone, setArchiveTone] = useState("")
  const [context, setContext] = useState(initialContext)
  const { symbol, market_type: marketType, strategy, timeframe } = context
  const [result, setResult] = useState<DisplayedAnalysis | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [loadingArchive, setLoadingArchive] = useState<number | null>(null)
  const request = useRef<PendingAnalysis | null>(null)
  const resultHeading = useRef<HTMLHeadingElement | null>(null)
  useEffect(() => () => request.current?.controller.abort(), [])

  const recentAnalysesQuery = useRecentAnalyses(16)

  const averageConfidence = useMemo(() => {
    const scores = (recentAnalysesQuery.data ?? [])
      .map((analysis) => analysis.confidenceScore)
      .filter((value): value is number => typeof value === "number")
    if (scores.length === 0) return "--"
    return `${Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length)}`
  }, [recentAnalysesQuery.data])

  const refreshPageData = () => recentAnalysesQuery.refetch()

  const runAnalysis = async (selection = context) => {
    const normalizedSymbol = analysisSymbol(selection.symbol)
    if (!allowed || request.current) return
    if (!normalizedSymbol) {
      setError("Geçerli bir sembol girin.")
      return
    }

    const controller = new AbortController()
    const pending: PendingAnalysis = { kind: "manual", controller }
    request.current = pending
    setIsLoading(true)
    setError(null)
    setNotice(null)
    try {
      const analysis = await fetchAIAnalysis({ ...selection, symbol: normalizedSymbol }, controller.signal)
      if (request.current === pending && !controller.signal.aborted) {
        const modelError = analysis.structured_analysis.error_code
        if (modelError) {
          setError(modelError === "timeout" ? "AI modeli zamanında yanıt vermedi." : "AI modeli kullanılabilir bir sonuç üretemedi.")
        } else {
          setResult({ kind: "manual", report: analysis })
          void recentAnalysesQuery.refetch()
        }
      }
    } catch (analysisError) {
      if (request.current === pending && !controller.signal.aborted) {
        const message = analysisError instanceof Error ? analysisError.message : "AI analizi alınamadı."
        if (analysisError instanceof ApiError && analysisError.status === 408) setError("Analiz isteği zaman aşımına uğradı.")
        else if (analysisError instanceof ApiError && analysisError.status === 400) setError(`Teknik veri veya istek doğrulanamadı. ${message}`)
        else setError(message)
      }
    } finally {
      if (request.current === pending) {
        request.current = null
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }
  }

  const cancelAnalysis = () => {
    const pending = request.current
    pending?.controller.abort()
    request.current = null
    setIsLoading(false)
    setLoadingArchive(null)
    setNotice(pending?.kind === "archive" ? "Arşiv kaydını bekleme iptal edildi." : "Analiz sonucunu bekleme iptal edildi.")
  }

  const openArchive = async (id: number) => {
    if (!allowed || request.current?.kind === "manual") return
    if (!request.current && result?.kind === "archive" && result.report.id === id) {
      resultHeading.current?.focus()
      return
    }
    request.current?.controller.abort()
    const controller = new AbortController()
    const pending: PendingAnalysis = { kind: "archive", controller }
    request.current = pending
    setLoadingArchive(id)
    setError(null)
    setNotice(null)
    try {
      const archive = await fetchAnalysis(id, controller.signal)
      if (request.current !== pending || controller.signal.aborted) return
      if (archive.signal_id !== null) {
        setError("Bu kayıt manuel analiz arşivinde bulunamadı.")
        return
      }
      const savedContext = archivedAnalysisContext(archive)
      if (savedContext) setContext(savedContext)
      else {
        const symbol = analysisSymbol(archive.symbol)
        const market = archive.market_type
        if (symbol && (market === "BIST" || market === "Kripto")) {
          setContext(current => ({ ...current, symbol, market_type: market }))
        }
      }
      setResult({ kind: "archive", report: archive })
    } catch (archiveError) {
      if (request.current === pending && !controller.signal.aborted) {
        setError(archiveError instanceof ApiError && archiveError.status === 404
          ? "Arşiv kaydı bulunamadı. Listeyi yenileyin."
          : "Arşiv kaydı açılamadı. Yeniden deneyin.")
      }
    } finally {
      if (request.current === pending) {
        request.current = null
        setLoadingArchive(null)
      }
    }
  }

  const archive = result?.kind === "archive" ? result.report : null
  const manual = result?.kind === "manual" ? result.report : null
  const savedContext = archive && archivedAnalysisContext(archive)
  const structured = result?.report.structured_analysis ?? null
  const inspectionRows = manual?.inspection.timeframes ?? archive?.archived_timeframes ?? []
  const reportTime = manual?.updated_at ?? archive?.created_at
  const reportStrategy = manual?.strategy ?? savedContext?.strategy
  const reportTimeframe = manual?.timeframe ?? savedContext?.timeframe
  const chosen = resolveAnalysisContext({ timeframe: reportTimeframe }).timeframe
  const selectedRows = inspectionRows.filter(row => chosen === "ALL" || resolveAnalysisContext({ timeframe: row.code }).timeframe === chosen)
  const dataSummary = selectedRows.length > 1 ? "Kaynak ve zamanlar periyot matrisinde"
    : selectedRows.length ? marketDataLabel(selectedRows[0]) : "Bu periyot için veri kaynağı ve sürümü kayıtlı değil"
  const confidence = structured?.confidence_score ?? archive?.confidence_score
  const risk = structured?.risk_level ?? archive?.risk_level
  const sentiment = structured?.sentiment_label ?? archive?.sentiment_label
  const archiveId = archive?.id
  useEffect(() => {
    if (archiveId !== undefined) resultHeading.current?.focus()
  }, [archiveId])
  const isRefreshing = recentAnalysesQuery.isFetching
  const search = archiveQuery.trim().toLocaleLowerCase("tr-TR")
  const recent = (recentAnalysesQuery.data ?? []).filter(analysis => analysis.signalId === null &&
    (!archiveTone || toneFromLabel(analysis.sentimentLabel) === archiveTone) &&
    (!search || [analysis.symbol, analysis.scenarioName, analysis.model].join(" ").toLocaleLowerCase("tr-TR").includes(search)))
  const resultMarket = result?.report.market_type === "Kripto" ? "Kripto" : "BIST"
  const resultSymbol = result?.report.symbol
  const resultParams = resultSymbol ? new URLSearchParams({ symbol: resultSymbol, market: resultMarket }) : null

  function exportJson() {
    if (!result) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.report, null, 2)], { type: "application/json" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `rapot-ai-${analysisSymbol(result.report.symbol) || "rapor"}.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function copyReport() {
    if (!result) return
    const report = [`# ${result.report.symbol}`, `${result.report.market_type} · ${reportStrategy ?? "—"} · Güven ${confidence ?? "—"}`,
      ...(selectedRows.length ? selectedRows.map(row => row.label + " · " + marketDataLabel(row)) : [dataSummary]),
      structured?.explanation ?? archive?.analysis_text ?? "", ...(structured?.summary.map(item => "- " + item) ?? [])].join("\n\n")
    try {
      await navigator.clipboard.writeText(report)
      setNotice("Rapor kopyalandı.")
    } catch {
      setNotice("Rapor panoya kopyalanamadı.")
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-3 p-3">
      <section className="border border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="label-uppercase">AI</div>
            <h1 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-foreground">
              Manuel yorum motoru
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Bir sembol, gösterge ve periyot seçerek kendi analizinizi başlatın. Analiz alarm veya emir oluşturmaz.
            </p>
          </div>
          <div className="flex items-center gap-2">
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
          </div>
        </div>
      </section>

      <section className="grid min-h-16 grid-cols-2 border border-border bg-surface md:grid-cols-4">
        <RibbonStat label="Sembol" value={symbol || "—"} />
        <RibbonStat label="AI Kaydı" value={`${recentAnalysesQuery.data?.length ?? 0}`} />
        <RibbonStat label="Ort. Güven" value={averageConfidence} tone="profit" />
        <RibbonStat
          label="Seçili"
          value={strategy}
        />
      </section>

      <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-3">
          <section className="border border-border bg-surface">
            <div className="border-b border-border px-3 py-2">
              <span className="label-uppercase">Komut satırı</span>
            </div>
            <div className="grid gap-2 p-3 lg:grid-cols-[minmax(0,1fr)_120px_120px_140px_auto]">
              <Input
                aria-label="Analiz sembolü"
                value={symbol}
                onChange={(event) => setContext({ ...context, symbol: event.target.value.toUpperCase() })}
                maxLength={20}
                placeholder="THYAO veya BTCUSDT"
                className="min-h-11 text-base uppercase sm:text-xs"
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
                onChange={(event) => setContext({ ...context, strategy: event.target.value as AnalysisContext["strategy"] })}
                className="min-h-11 border border-border bg-base px-2 text-base text-foreground outline-none sm:text-xs"
              >
                <option value="HUNTER">HUNTER</option>
                <option value="COMBO">COMBO</option>
              </select>

              <select
                aria-label="Piyasa"
                value={marketType}
                onChange={(event) => setContext({ ...context, market_type: event.target.value as AnalysisContext["market_type"] })}
                className="min-h-11 border border-border bg-base px-2 text-base text-foreground outline-none sm:text-xs"
              >
                <option value="AUTO">AUTO</option>
                <option value="BIST">BIST</option>
                <option value="Kripto">Kripto</option>
              </select>

              <select
                aria-label="Periyot"
                value={timeframe}
                onChange={(event) => setContext({ ...context, timeframe: event.target.value as AnalysisContext["timeframe"] })}
                className="min-h-11 border border-border bg-base px-2 text-base text-foreground outline-none sm:text-xs"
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
                variant="outline"
                className="min-h-11 text-xs"
                onClick={() => runAnalysis()}
                disabled={isLoading || loadingArchive !== null || !allowed}
                aria-busy={isLoading}
              >
                {isLoading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Brain className="mr-1.5 h-3.5 w-3.5" />}
                {isLoading ? "Yorumlanıyor" : "AI Yorumla"}
              </Button>

            </div>
          </section>

          {isLoading && <div role="status" className="flex flex-wrap items-center justify-between gap-2 border border-border bg-surface px-3 py-2 text-xs">
            <p>{result ? "Analiz hazırlanıyor. Önceki sonuç aşağıda gösteriliyor." : "Veri ve model yanıtı bekleniyor…"}</p>
            <Button type="button" variant="outline" size="sm" onClick={cancelAnalysis}>Beklemeyi iptal et</Button>
          </div>}
          {loadingArchive !== null && <div role="status" className="flex flex-wrap items-center justify-between gap-2 border border-border bg-surface px-3 py-2 text-xs">
            <p>Arşiv kaydı açılıyor…</p>
            <Button type="button" variant="outline" size="sm" onClick={cancelAnalysis}>Beklemeyi iptal et</Button>
          </div>}
          {notice && <p role="status" className="text-xs text-muted-foreground">{notice}</p>}
          {error ? (
            <section role="alert" className="border border-[rgba(239,68,68,0.35)] bg-surface px-3 py-3 text-xs text-loss">
              {error}{result && " Önceki analiz aşağıda gösteriliyor."}
            </section>
          ) : null}

          {!result && !error && !isLoading && loadingArchive === null ? (
            <section className="border border-dashed border-border bg-surface px-4 py-12">
              <div className="label-uppercase">Hazır</div>
              <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                Sembolü girin, gösterge ve periyodu seçin, ardından AI Yorumla düğmesine basın.
                Sonuçlar yalnız sizin isteğinizle oluşturulur; sağlayıcı verisi ve model erişimi gerekir.
              </div>
            </section>
          ) : null}

          <div className="flex flex-wrap gap-2" aria-label="Hızlı sembol seçimi">
            {quickSymbols.map(item => <Button key={item} type="button" variant="outline" disabled={isLoading}
              onClick={() => setContext(current => ({ ...current, symbol: item, market_type: item.endsWith("USDT") ? "Kripto" : "BIST" }))}>{item}</Button>)}
          </div>
          {result ? (
            <>
              <section className="grid gap-3 xl:grid-cols-[minmax(0,1.45fr)_320px]">
                <div className="border border-border bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <h2 ref={resultHeading} tabIndex={-1} className="label-uppercase scroll-mt-24">{archive ? "Arşiv kaydı" : "AI çıktısı"}</h2>
                      <div className="mt-1 flex items-center gap-2">
                        {sentiment && <span className={cn("signal-badge", toneClass(toneFromLabel(sentiment)))}>{sentiment}</span>}
                        {confidence != null && <span className="mono-numbers inline-flex items-center gap-1 text-sm text-foreground">
                          Güven {confidence}<meter aria-label="Güven puanı" min={0} max={100} value={confidence} className="w-16" />
                        </span>}
                        {risk && <span className="mono-numbers text-sm text-muted-foreground">Risk {risk}</span>}
                      </div>
                    </div>
                    <div className="text-right text-[10px] text-muted-foreground">
                      <div>{result.report.symbol} / {result.report.market_type}</div>
                      {reportStrategy && reportTimeframe && <div>{reportStrategy} · {timeframeLabel(reportTimeframe)}</div>}
                      {reportTime && Number.isFinite(Date.parse(reportTime)) && <div>Analiz zamanı {new Date(reportTime).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</div>}
                      <div className="break-words">{archive ? "Arşiv verisi" : "Analiz verisi"} · {dataSummary}</div>
                      {savedContext && <Button type="button" size="sm" variant="outline" className="mt-2 min-h-10"
                        disabled={isLoading || loadingArchive !== null} onClick={() => runAnalysis(savedContext)}>Yeniden yorumla</Button>}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => void copyReport()}>Raporu kopyala</Button>
                    <Button type="button" variant="outline" size="sm" onClick={exportJson}>JSON indir</Button>
                    {resultParams && <Link className="inline-flex min-h-9 items-center text-xs underline" href={`/chart?${resultParams}`}>Grafiği aç</Link>}
                    {resultParams && <Link className="inline-flex min-h-9 items-center text-xs underline" href={`/alarms?${resultParams}`}>Alarm taslağı</Link>}
                  </div>

                  <div className="mt-4 max-w-4xl whitespace-pre-wrap break-words text-sm leading-7 text-foreground">
                    {structured?.explanation ?? archive?.analysis_text}
                  </div>

                  {structured && structured.summary.length > 0 && <ul className="mt-4 grid gap-2">
                    {structured.summary.map((item, index) => (
                      <li
                        key={`${item}:${index}`}
                        className="whitespace-pre-wrap break-words border border-[rgba(255,255,255,0.04)] bg-base px-3 py-2 text-xs text-foreground"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>}
                </div>

                {(structured || archive?.provider || archive?.model) && <div className="min-w-0 space-y-3">
                  <section className="border border-border bg-surface p-3">
                    <div className="label-uppercase">Model izi</div>
                    <div className="mt-3 grid gap-2">
                      <MetricRow label="Sağlayıcı" value={structured?.provider || archive?.provider || "—"} />
                      <MetricRow label="Model" value={structured?.model || archive?.model || "—"} />
                      <MetricRow label="Prompt" value={structured?.prompt_version || archive?.prompt_version || "—"} />
                      {structured && <>
                        <MetricRow label="Teknik görüş" value={`${structured.technical_view.bias} / ${structured.technical_view.strength}`} />
                        <MetricRow label="Haber görüşü" value={`${structured.news_view.bias} / ${structured.news_view.strength}`} />
                        <MetricRow label="Başlık" value={`${structured.news_view.headline_count}`} />
                      </>}
                    </div>
                  </section>

                  {structured && <section className="border border-border bg-surface p-3">
                    <div className="label-uppercase">Seviye matrisi</div>
                    <div className="mt-3 grid gap-2 lg:grid-cols-2 xl:grid-cols-1">
                      <LevelCluster title="Destek" values={structured.key_levels.support} tone="profit" />
                      <LevelCluster title="Direnç" values={structured.key_levels.resistance} tone="loss" />
                    </div>
                  </section>}
                  {!!structured?.technical_view.conflicts.length && <section className="border border-border bg-surface p-3">
                    <div className="label-uppercase">Teknik ayrışmalar</div>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {structured.technical_view.conflicts.map((item, index) => <li key={index} className="whitespace-pre-wrap break-words">{item}</li>)}
                    </ul>
                  </section>}
                </div>}
              </section>

              {inspectionRows.length > 0 && <section className="border border-border bg-surface">
                <div className="border-b border-border px-3 py-2">
                  <span className="label-uppercase">Periyot matrisi</span>
                </div>
                <div className="grid gap-px bg-[rgba(255,255,255,0.04)] md:grid-cols-2 xl:grid-cols-5">
                  {inspectionRows.map((timeframeRow) => (
                    <TimeframeMatrixCard key={timeframeRow.code} timeframe={timeframeRow} />
                  ))}
                </div>
              </section>}
            </>
          ) : null}
        </div>

        <aside className="flex min-h-0 flex-col gap-3">
          <section className="min-h-0 flex-1 border border-border bg-surface">
            <div className="border-b border-border px-3 py-2">
              <span className="label-uppercase">Manuel analizler</span>
            </div>
            <div className="grid gap-2 border-b border-border p-3">
              <Input type="search" aria-label="Arşivde ara" placeholder="Arşivde ara…" value={archiveQuery}
                onChange={event => setArchiveQuery(event.target.value)} />
              <select aria-label="Arşiv görünümü" className="h-9 rounded-sm border border-border bg-base px-2 text-xs"
                value={archiveTone} onChange={event => setArchiveTone(event.target.value)}>
                <option value="">Tüm görünümler</option><option value="profit">Olumlu</option>
                <option value="loss">Olumsuz</option><option value="neutral">Nötr</option>
              </select>
            </div>
            <div className="max-h-[420px] overflow-auto">
              {recentAnalysesQuery.isError && <p role="alert" className="px-3 py-2 text-xs text-loss">Analiz geçmişi yenilenemedi.</p>}
              {recentAnalysesQuery.isLoading ? (
                <div className="px-3 py-6 text-center text-xs text-muted-foreground">Yükleniyor...</div>
              ) : recent.length === 0 && !recentAnalysesQuery.isError ? (
                <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                  {search || archiveTone ? "Filtreye uyan kayıt yok." : "Henüz manuel analiz kaydı yok."}
                </div>
              ) : (
                recent.map((analysis) => (
                  <button
                    key={analysis.id}
                    type="button"
                    onClick={() => openArchive(analysis.id)}
                    disabled={isLoading}
                    aria-pressed={archive?.id === analysis.id}
                    aria-busy={loadingArchive === analysis.id}
                    className="block w-full border-b border-[rgba(255,255,255,0.04)] px-3 py-2 text-left last:border-b-0 hover:bg-raised aria-pressed:bg-raised"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">
                          {analysis.symbol}{analysis.scenarioName ? ` · ${analysis.scenarioName}` : ""}
                        </div>
                        <div className="mt-1 text-[10px] text-muted-foreground">
                          {analysis.model || "--"}
                        </div>
                      </div>
                      <span className={cn("signal-badge", toneClass(toneFromLabel(analysis.sentimentLabel)))}>
                        {analysis.sentimentLabel || "--"}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                      <span>Güven {analysis.confidenceScore ?? "--"}</span>
                      <span>{getTimeAgo(analysis.createdAt)}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>
        </aside>
      </section>
      <details className="border border-border bg-surface p-3"><summary className="cursor-pointer text-sm font-medium text-foreground">Göstergeleri AI olmadan incele</summary><div className="mt-3"><StrategyInspectorPanel key={`${symbol}:${marketType}:${strategy}`} selectedSymbol={symbol} selectedMarketType={marketType === "AUTO" ? null : marketType} selectedStrategy={strategy} /></div></details>
    </div>
  )
}

function RibbonStat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: "profit" | "loss"
}) {
  return (
    <div className="border-r border-border px-3 py-2 last:border-r-0">
      <div className="label-uppercase">{label}</div>
      <div className={cn("mono-numbers mt-1 text-sm text-foreground", tone === "profit" && "text-profit", tone === "loss" && "text-loss")}>
        {value}
      </div>
    </div>
  )
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border border-[rgba(255,255,255,0.04)] bg-base px-2 py-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="mono-numbers min-w-0 break-all text-right text-foreground">{value}</span>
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
    <div className="border border-[rgba(255,255,255,0.04)] bg-base p-2">
      <div className="label-uppercase">{title}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        {(values.length > 0 ? values : ["--"]).map((value) => (
          <span key={`${title}:${value}`} className={cn("signal-badge", tone === "profit" ? "signal-buy" : "signal-sell")}>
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
          <div className="mono-numbers mt-1 text-[10px] text-muted-foreground">{timeframe.code}</div>
        </div>
        <span className={cn("signal-badge", toneClass(toneFromLabel(timeframe.signal_status)))}>
          {timeframe.signal_status}
        </span>
      </div>
      <div className="mt-3 grid gap-1 text-[11px]">
        <MatrixRow label="Fiyat" value={formatTimeframePrice(timeframe.price)} />
        <MatrixRow label="Tarih" value={timeframe.date || "--"} />
          <p className="break-words text-muted-foreground">{marketDataLabel(timeframe)}</p>
        <MatrixRow label={timeframe.primary_score_label} value={timeframe.primary_score || "--"} />
        <MatrixRow label={timeframe.secondary_score_label} value={timeframe.secondary_score || "--"} />
        <MatrixRow label="Aktif" value={timeframe.active_indicators || "--"} />
      </div>
    </div>
  )
}

function MatrixRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.04)] py-1 last:border-b-0">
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
  return "bg-[rgba(245,158,11,0.12)] text-[var(--neutral)]"
}

function formatTimeframePrice(value: number | string | null): string {
  if (value === null || value === "") return "--"
  if (typeof value === "number") {
    return value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  }
  return String(value)
}
