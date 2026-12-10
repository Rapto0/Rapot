"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Brain, Check, Copy, Download, FolderArchive, LineChart, RefreshCw } from "lucide-react"
import { PageShell } from "@/components/ui/page-shell"
import { KpiRibbon } from "@/components/ui/kpi-ribbon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { API_BASE_URL, fetchApi } from "@/lib/api/core"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import { cn } from "@/lib/utils"

interface SavedResearch {
  id: string
  name: string
  operation: string
  params: Record<string, unknown>
}

function extractSymbolFromParams(params: Record<string, unknown>): {
  symbol: string
  market: "BIST" | "Kripto"
} | null {
  const raw =
    typeof params.symbol === "string"
      ? params.symbol
      : typeof params.ticker === "string"
        ? params.ticker
        : null
  if (!raw) return null
  const cleaned = raw.trim().toUpperCase().replace(/^BIST:/, "").replace(/^BINANCE:/, "")
  if (!/^[A-Z0-9]{2,16}$/.test(cleaned)) return null
  const market = cleaned.endsWith("USDT") ? "Kripto" : "BIST"
  return { symbol: cleaned, market }
}

function formatParamValue(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "boolean") return value ? "Evet" : "Hayır"
  if (typeof value === "number" || typeof value === "string") return String(value)
  return JSON.stringify(value)
}

export default function ResearchPage() {
  const { allowed, sessionKey } = usePrivateMarket()
  const [search, setSearch] = useState("")
  const [operationFilter, setOperationFilter] = useState("ALL")
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const saved = useQuery({
    queryKey: ["research-saved", sessionKey],
    queryFn: ({ signal }) =>
      fetchApi<SavedResearch[]>(API_BASE_URL + "/research/saved", { signal }),
    enabled: allowed,
    retry: false,
  })

  const items = useMemo(() => saved.data ?? [], [saved.data])

  const operations = useMemo(() => {
    const set = new Set<string>()
    for (const item of items) {
      if (item.operation) set.add(item.operation)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "tr-TR"))
  }, [items])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr-TR")
    return items.filter((item) => {
      if (operationFilter !== "ALL" && item.operation !== operationFilter) return false
      if (q) {
        const hay = `${item.name} ${item.operation} ${JSON.stringify(item.params)}`.toLocaleLowerCase("tr-TR")
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [items, operationFilter, search])

  const totalParamKeys = useMemo(
    () => items.reduce((sum, item) => sum + Object.keys(item.params ?? {}).length, 0),
    [items]
  )

  const copyStudyJson = async (item: SavedResearch) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(item, null, 2))
      setCopiedId(item.id)
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000)
    } catch {
      /* Ignore clipboard permission errors */
    }
  }

  const exportArchiveJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      count: filteredItems.length,
      studies: filteredItems,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "rapot-kayitli-arastirmalar.json"
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <PageShell
      label="Kişisel Çalışma Alanı"
      title="Araştırma Merkezi"
      description="Kayıtlı araştırma şablonları, parametre incelemesi ve salt okunur çalışma arşivi."
      actions={
        allowed ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={exportArchiveJson}
              disabled={filteredItems.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              Arşivi indir (JSON)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() => void saved.refetch()}
              disabled={saved.isFetching}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", saved.isFetching && "animate-spin")} />
              Yenile
            </Button>
          </div>
        ) : null
      }
    >
      <div
        role="status"
        className="terminal-panel flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground"
      >
        <span>
          Yeni araştırma sorguları için veri kaynağı yapılandırılmadı. Daha önce kaydedilmiş çalışmalarınız aşağıda salt okunur arşiv olarak korunur ve dışa aktarılabilir.
        </span>
        <div className="flex items-center gap-3">
          <Link href="/scanner" className="font-medium text-primary underline underline-offset-4">
            RSI Takipçisi
          </Link>
          <Link href="/ai" className="font-medium text-primary underline underline-offset-4">
            Manuel AI Analizi
          </Link>
        </div>
      </div>

      {!allowed ? (
        <section className="terminal-panel space-y-3 p-5">
          <h2 className="text-sm font-semibold text-foreground">Yönetici oturumu gerekli</h2>
          <p className="text-xs leading-5 text-muted-foreground">
            Kayıtlı araştırma şablonları ve çalışma parametreleri yalnız yönetici oturumunda görüntülenir.
          </p>
          <Link
            className="inline-flex min-h-10 items-center text-xs font-medium text-primary underline underline-offset-4"
            href="/login?next=%2Fresearch"
          >
            Kayıtlı çalışmaları görmek için giriş yap
          </Link>
        </section>
      ) : (
        <>
          <KpiRibbon
            items={[
              { label: "Kayıtlı Çalışma", value: `${items.length}` },
              { label: "İşlem Türü", value: `${operations.length}` },
              { label: "Toplam Parametre", value: `${totalParamKeys}` },
              { label: "Arşiv Durumu", value: "Salt Okunur · JSON" },
            ]}
          />

          <section className="terminal-panel space-y-3 p-4" aria-labelledby="saved-research">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <FolderArchive className="h-4 w-4 text-primary" />
                <h2 id="saved-research" className="text-sm font-semibold text-foreground">
                  Kayıtlı çalışmalar
                </h2>
                <span className="mono-numbers rounded-sm border border-border bg-base px-2 py-0.5 text-[11px] text-muted-foreground">
                  {filteredItems.length} / {items.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="search"
                  aria-label="Kayıtlı çalışmalarda ara"
                  placeholder="Çalışma, işlem veya sembol ara…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-8 w-56 text-xs"
                />
              </div>
            </div>

            {operations.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={operationFilter === "ALL"}
                  onClick={() => setOperationFilter("ALL")}
                  className={cn(
                    "rounded-sm border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    operationFilter === "ALL"
                      ? "border-primary/50 bg-primary/10 text-foreground"
                      : "border-border bg-base text-muted-foreground hover:bg-raised"
                  )}
                >
                  Tümü ({items.length})
                </button>
                {operations.map((op) => (
                  <button
                    key={op}
                    type="button"
                    aria-pressed={operationFilter === op}
                    onClick={() => setOperationFilter(op)}
                    className={cn(
                      "rounded-sm border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      operationFilter === op
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border bg-base text-muted-foreground hover:bg-raised"
                    )}
                  >
                    {op}
                  </button>
                ))}
              </div>
            ) : null}

            {saved.isPending ? (
              <p role="status" className="py-6 text-center text-xs text-muted-foreground">
                Çalışmalar yükleniyor…
              </p>
            ) : null}

            {saved.isError ? (
              <p
                role="alert"
                className="rounded-sm border border-loss/40 bg-loss/10 px-3 py-2.5 text-xs text-loss"
              >
                Kayıtlı çalışmalar alınamadı.
              </p>
            ) : null}

            {!saved.isPending && !saved.isError && items.length === 0 ? (
              <div className="rounded-sm border border-dashed border-border bg-base/50 px-4 py-8 text-center text-xs text-muted-foreground">
                Kayıtlı çalışma yok. Sembol bazlı yeni incelemeler için{" "}
                <Link href="/chart" className="text-primary underline">
                  Gelişmiş Grafik
                </Link>
                ,{" "}
                <Link href="/scanner" className="text-primary underline">
                  RSI Takipçisi
                </Link>{" "}
                veya{" "}
                <Link href="/ai" className="text-primary underline">
                  Manuel AI
                </Link>{" "}
                ekranlarını kullanabilirsiniz.
              </div>
            ) : null}

            {!saved.isPending && !saved.isError && items.length > 0 && filteredItems.length === 0 ? (
              <div className="rounded-sm border border-dashed border-border bg-base/50 px-4 py-6 text-center text-xs text-muted-foreground">
                Arama veya işlem filtresine uyan kayıtlı çalışma bulunamadı.
              </div>
            ) : null}

            <div className="grid gap-2.5">
              {filteredItems.map((item) => {
                const entries = Object.entries(item.params ?? {})
                const extracted = extractSymbolFromParams(item.params ?? {})
                return (
                  <article
                    key={item.id}
                    className="rounded-sm border border-border bg-base p-3.5 transition-colors hover:border-border-strong"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-foreground">{item.name}</h3>
                          <span className="mono-numbers rounded-sm border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-primary">
                            {item.operation}
                          </span>
                          <span className="mono-numbers text-[11px] text-muted-foreground">
                            {entries.length} parametre
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {extracted ? (
                          <>
                            <Link
                              href={`/chart?symbol=${encodeURIComponent(extracted.symbol)}&market=${extracted.market}`}
                              className="inline-flex h-7 items-center gap-1 rounded-sm border border-border bg-surface px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-raised"
                            >
                              <LineChart className="h-3 w-3 text-primary" />
                              {extracted.symbol} Grafik
                            </Link>
                            <Link
                              href="/ai"
                              className="inline-flex h-7 items-center gap-1 rounded-sm border border-border bg-surface px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-raised"
                            >
                              <Brain className="h-3 w-3 text-primary" />
                              AI Laboratuvarı
                            </Link>
                          </>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 px-2 text-[11px]"
                          onClick={() => void copyStudyJson(item)}
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3 w-3 text-profit" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedId === item.id ? "Kopyalandı" : "JSON kopyala"}
                        </Button>
                      </div>
                    </div>

                    {entries.length > 0 ? (
                      <dl className="mt-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {entries.map(([key, value]) => (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-2 rounded-sm border border-border/60 bg-surface px-2.5 py-1.5 text-xs"
                          >
                            <dt className="truncate text-muted-foreground">{key}</dt>
                            <dd className="mono-numbers truncate font-medium text-foreground">
                              {formatParamValue(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}

                    <details className="mt-2.5 border-t border-border/60 pt-2 text-xs">
                      <summary className="cursor-pointer select-none text-[11px] font-medium text-muted-foreground hover:text-foreground">
                        Ham JSON yapısını görüntüle
                      </summary>
                      <pre className="mono-numbers mt-2 overflow-auto rounded-sm border border-border bg-surface p-2.5 text-[11px] text-foreground">
                        {JSON.stringify(item.params, null, 2)}
                      </pre>
                    </details>
                  </article>
                )
              })}
            </div>
          </section>
        </>
      )}
    </PageShell>
  )
}
