"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { fetchLogPage, fetchTelemetry } from "@/lib/api/client"
import { useApiHealth, useAlarmRuntimeHealth } from "@/lib/hooks/use-health"
import { useSession } from "@/lib/hooks/use-session"
import { cn } from "@/lib/utils"
import { PageShell } from "@/components/ui/page-shell"
import { KpiRibbon } from "@/components/ui/kpi-ribbon"
import { BistSessionStatus } from "@/components/dashboard/bist-session-status"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type LogLevelFilter = "ALL" | "ERROR" | "WARNING" | "INFO"

const LEVEL_OPTIONS: readonly { value: LogLevelFilter; label: string }[] = [
  { value: "ALL", label: "Tümü" },
  { value: "ERROR", label: "Hata" },
  { value: "WARNING", label: "Uyarı" },
  { value: "INFO", label: "Bilgi" },
]

const formatDuration = (value: number | null | undefined, unit: string) =>
  value == null ? "—" : `${value.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ${unit}`

function MeasurementTime({ value }: { value?: number | null }) {
  if (value == null) return <>Henüz yok</>
  const date = new Date(value)
  return <time dateTime={date.toISOString()}>{date.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</time>
}

export default function HealthPage() {
  const health = useApiHealth()
  const alarms = useAlarmRuntimeHealth()
  const session = useSession()
  const allowed = Boolean(session?.user.is_admin && !session.user.disabled)
  const identity = [session?.user.username, session?.expiresAt]
  const [logLevel, setLogLevel] = useState<LogLevelFilter>("ALL")
  const [logSearch, setLogSearch] = useState("")
  const [logsPaused, setLogsPaused] = useState(false)
  const [olderPage, setOlderPage] = useState<{ owner: string; cursor: string } | null>(null)
  const telemetry = useQuery({
    queryKey: ["ops-telemetry", ...identity],
    queryFn: ({ signal }) => fetchTelemetry(signal),
    enabled: allowed, refetchInterval: 30_000, staleTime: 15_000, retry: false, refetchIntervalInBackground: false,
  })
  const metrics = allowed ? telemetry.data : undefined
  const logOwner = JSON.stringify(identity)
  const before = olderPage?.owner === logOwner ? olderPage.cursor : undefined

  const {
    data: logPage,
    isLoading: logsLoading,
    isError: logsError,
    error: logsErrorObj,
    refetch: refetchLogs,
    isFetching: logsFetching,
  } = useQuery({
    queryKey: ["logs", ...identity, logLevel, before],
    queryFn: ({ signal }) => fetchLogPage({ limit: 120, level: logLevel === "ALL" ? undefined : logLevel, before, signal }),
    enabled: allowed,
    refetchInterval: logsPaused || before ? false : 15_000,
    refetchOnWindowFocus: !logsPaused && !before,
    refetchOnReconnect: !logsPaused && !before,
    refetchIntervalInBackground: false,
    retry: false,
  })

  const logs = logPage?.entries
  const filteredLogs = useMemo(() => {
    const query = logSearch.trim().toLocaleLowerCase("tr-TR")
    return (logs ?? []).filter((entry) =>
      `${entry.level} ${entry.message} ${entry.timestamp}`.toLocaleLowerCase("tr-TR").includes(query)
    )
  }, [logs, logSearch])

  const exportLogsText = () => {
    const content = filteredLogs
      .map((entry) => `[${entry.timestamp}] [${entry.level}] ${entry.message}`)
      .join("\n")
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "rapot-sistem-loglari.log"
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }


  if (!allowed) return <PageShell label="Sağlık" title="Sistem sağlığı" description="API ve sunucu alarm motorunun durumu.">
    <p className="text-sm text-muted-foreground">Bu ekran yönetici oturumu gerektirir.</p>
    <Link href="/login?next=%2Fhealth" className="text-sm text-primary underline">Giriş yap</Link>
  </PageShell>

  const levelCount = (...levels: string[]) => filteredLogs.filter(entry => levels.includes(entry.level)).length
  const healthFetching = health.isFetching || alarms.isFetching || telemetry.isFetching
  const hasLogs = Boolean(logPage)

  return (
    <PageShell
      label="Sağlık"
      title="Sistem sağlığı"
      description="Ana API, veri kaynakları, sunucu alarm motoru ve kayıtlar."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("signal-badge", health.tone === "profit" ? "signal-buy" : health.tone === "loss" ? "signal-sell" : "signal-neutral")}>API: {health.label}</span>
          <Button type="button" variant="outline" className="min-h-11" disabled={healthFetching} onClick={() => {
            void health.refetch()
            void telemetry.refetch()
            void alarms.refetch()
          }}>{healthFetching ? "Ölçülüyor…" : "Yeniden ölç"}</Button>
        </div>
      }
    >
      <KpiRibbon
        className="h-auto min-h-16 [&>div]:min-h-16 [&>div:nth-child(-n+2)]:border-b md:[&>div:nth-child(-n+2)]:border-b-0"
        items={[
          { label: "API", value: health.label, tone: health.tone },
          { label: "Veritabanı", value: health.database },
          { label: "Realtime servisi", value: health.realtime },
          { label: "API çalışma süresi", value: health.uptime },
        ]}
      />
      <p className="text-xs text-muted-foreground">Son başarılı API sorgusu <MeasurementTime value={health.lastMeasuredAt} /></p>

      <section className="space-y-3 border border-border bg-surface p-4" aria-labelledby="data-sources-heading">
        <h2 id="data-sources-heading" className="scroll-mt-20 text-sm font-semibold text-foreground">Veri kaynakları</h2>
        <dl className="grid gap-3 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">BIST · gecikmeli grafik ve son kapanışlar</dt>
            <dd className="mt-1 font-medium"><BistSessionStatus /></dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Kripto fiyat ve mum kaynağı</dt>
            <dd className="mt-1 font-medium">Binance</dd>
          </div>
        </dl>
        {telemetry.isError && <p role="alert" className="text-warning text-xs">Kaynak ölçümleri yenilenemedi.{metrics ? " Son başarılı ölçüm gösteriliyor." : ""}</p>}
        {metrics && <>
          <p className="text-xs text-muted-foreground">Son kaynak ölçümü <MeasurementTime value={telemetry.dataUpdatedAt} /> · Ölçülmeyen değerler çizgiyle gösterilir.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs [&_th]:p-2 [&_td]:p-2">
              <thead className="text-muted-foreground"><tr><th>Sağlayıcı</th><th>Durum</th><th>Gecikme</th><th>Kota</th><th>Devre kesici</th></tr></thead>
              <tbody>{metrics.providers?.map(p => <tr key={p.name} className="border-t border-border">
                <th scope="row">{p.name}</th><td>{p.status}</td><td>{formatDuration(p.latency_ms, "ms")}</td><td>{p.quota ?? "—"}</td><td>{p.circuit ?? "—"}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <h3 className="text-sm font-semibold">Sunucu ve önbellek</h3>
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["CPU", formatDuration(metrics.cpu_percent, "%")],
              ["Yük · 1 dk", formatDuration(metrics.load_1m, "")],
              ["Boş RAM", formatDuration(metrics.ram_available_mb, "MB")],
              ["Kullanılan takas", formatDuration(metrics.swap_used_mb, "MB")],
              ["Boş disk", formatDuration(metrics.disk_free_mb, "MB")],
              ["Önbellek", formatDuration(metrics.cache_entries, "kayıt")],
            ].map(([label, value]) => <div key={label} className="border border-border bg-base p-2">
              <dt className="text-muted-foreground">{label}</dt><dd className="mono-numbers mt-1">{value}</dd>
            </div>)}
          </dl>
        </>}
        <Link href="/scanner" className="inline-flex min-h-11 items-center text-xs text-primary underline">RSI takipçisini aç</Link>
      </section>

      <section className="space-y-3 border border-border bg-surface p-4" aria-labelledby="alarm-runtime-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="alarm-runtime-heading" className="text-sm font-semibold text-foreground">Sunucu alarm motoru</h2>
          <span className={cn("signal-badge", alarms.tone === "profit" ? "signal-buy" : alarms.tone === "loss" ? "signal-sell" : "signal-neutral")}>{alarms.label}</span>
        </div>
        <p className="text-xs text-muted-foreground">API bağlantısı ve alarm motoru ayrı kontrol edilir. Motorun çalışması, bütün fiyatların güncel veya bütün kuralların kontrol edilmiş olduğu anlamına gelmez.</p>
        <dl className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-muted-foreground">Son başarılı alarm durumu sorgusu</dt><dd><MeasurementTime value={alarms.lastMeasuredAt} /></dd></div>
          <div><dt className="text-muted-foreground">Son kontrol turu</dt><dd><MeasurementTime value={alarms.lastCycle} /></dd></div>
          <div><dt className="text-muted-foreground">Son kontrol turunun süresi</dt><dd>{formatDuration(alarms.lastCycleDuration, "ms")}</dd></div>
          <div><dt className="text-muted-foreground">Bekleyen bildirim</dt><dd>{alarms.pendingDeliveries ?? "—"}</dd></div>
          <div><dt className="text-muted-foreground">Güncel / izlenen sembol</dt><dd>{alarms.freshSymbols ?? "—"} / {alarms.trackedSymbols ?? "—"}</dd></div>
          <div><dt className="text-muted-foreground">En eski fiyat alımı</dt><dd>{formatDuration(alarms.quoteAge, "sn")}</dd></div>
          <div><dt className="text-muted-foreground">En eski fiyatın kaynak yaşı</dt><dd>{formatDuration(alarms.sourceAge, "sn")}</dd></div>
          <div><dt className="text-muted-foreground">Telegram bağlantısı</dt><dd>{alarms.telegramConfigured === null ? "Bilinmiyor" : alarms.telegramConfigured ? "Tanımlı" : "Tanımlı değil"}</dd></div>
        </dl>
        <p className="text-xs text-muted-foreground">Telegram yalnız kendi alarmınızda bildirim seçeneğini açtığınızda kullanılır.</p>
        <Link href="/alarms" className="inline-flex min-h-11 items-center text-xs text-primary underline">Alarm merkezini aç</Link>
      </section>

      <section className="grid min-h-0 min-w-0 flex-1 gap-3" aria-labelledby="system-log-heading">
        <div className="min-h-[420px] min-w-0 border border-border bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="system-log-heading" className="text-sm font-semibold">Sistem kayıtları</h2>
              <span className="mono-numbers text-[11px] text-muted-foreground">
                {filteredLogs.length} / {logs?.length ?? 0} satır
              </span>
              <span className="text-xs text-loss">Hata {levelCount("ERROR", "CRITICAL")}</span>
              <span className="text-xs text-warning">Uyarı {levelCount("WARNING", "WARN")}</span>
              <span className="text-xs text-muted-foreground">Bilgi {levelCount("INFO")}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1" role="group" aria-label="Log seviyesi filtresi">
                {LEVEL_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={logLevel === option.value}
                    onClick={() => {
                      setLogLevel(option.value)
                      setOlderPage(null)
                    }}
                    className={cn(
                      "min-h-9 rounded-sm border px-2.5 text-xs transition-colors",
                      logLevel === option.value ? "border-foreground/40 bg-raised text-foreground" : "border-border text-muted-foreground hover:bg-raised"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <Button type="button" variant="outline" size="sm" className="min-h-9 text-xs"
                disabled={!filteredLogs.length} onClick={exportLogsText}>Log indir (.log)</Button>
              <Input
                type="search"
                aria-label="Bu sayfadaki loglarda ara"
                placeholder="Bu sayfada ara…"
                value={logSearch}
                onChange={(event) => setLogSearch(event.target.value)}
                className="min-h-11 w-44 text-base sm:min-h-9 sm:text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 text-xs"
                aria-pressed={logsPaused}
                disabled={Boolean(before)}
                onClick={() => setLogsPaused((value) => !value)}
              >
                {logsPaused ? "Akışı sürdür" : "Duraklat"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 text-xs"
                onClick={() => void refetchLogs()}
                disabled={logsFetching}
              >
                {logsFetching ? "Yenileniyor..." : "Yenile"}
              </Button>
            </div>
          </div>

          <p className="border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
            {before ? "Arşiv sayfası" : logsPaused ? "Akış duraklatıldı" : "En yeni kayıtlar · 15 sn’de bir yenilenir"} · Zamanlar sunucu kayıt saatinde
          </p>
          <div className="max-h-[520px] overflow-auto bg-base p-2" role="region" aria-label="Log satırları" tabIndex={0}>
            {logsLoading ? (
              <div className="px-2 py-6 text-center text-xs text-muted-foreground">Yükleniyor...</div>
            ) : null}

            {!logsLoading && logsError ? (
              <div role="alert" className="space-y-2 px-2 py-3 text-center">
                <div className="text-xs text-loss">{hasLogs ? "Loglar yenilenemedi. Son alınan kayıtlar gösteriliyor." : "Loglar yüklenemedi."}</div>
                {logsErrorObj instanceof Error ? (
                  <div className="text-[11px] text-muted-foreground">{logsErrorObj.message}</div>
                ) : null}
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => void refetchLogs()} disabled={logsFetching}>
                  {logsFetching ? "Yenileniyor..." : "Tekrar dene"}
                </Button>
              </div>
            ) : null}

            {!logsLoading && (!logsError || hasLogs) && filteredLogs.length === 0 ? (
              <div className="px-2 py-6 text-center text-xs text-muted-foreground">
                {logs && logs.length > 0 ? "Aramaya uyan log satırı yok." : "Bu sayfada log bulunamadı."}
              </div>
            ) : null}

            {!logsLoading && filteredLogs.map((log, index) => (
                <LogLine key={`${log.timestamp}-${index}`} log={log} />
              ))}
          </div>
          {before || logPage?.nextCursor ? (
            <div className="flex justify-between gap-2 border-t border-border px-3 py-2">
              <Button type="button" variant="outline" size="sm" disabled={!before} onClick={() => setOlderPage(null)}>
                En yeni kayıtlar
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={!logPage?.nextCursor || logsFetching || logsError}
                onClick={() => {
                  if (logPage?.nextCursor) setOlderPage({ owner: logOwner, cursor: logPage.nextCursor })
                }}>
                Daha eski kayıtlar
              </Button>
            </div>
          ) : null}
        </div>

      </section>
    </PageShell>
  )
}

function LogLine({
  log,
}: {
  log: {
    timestamp: string
    level: string
    message: string
  }
}) {
  const levelClass =
    log.level === "ERROR" || log.level === "CRITICAL"
      ? "text-loss"
      : log.level === "WARNING"
        ? "text-warning"
        : "text-muted-foreground"

  return (
    <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,4rem)] gap-x-2 gap-y-0.5 border-b border-border px-2 py-1.5 text-xs last:border-b-0 sm:grid-cols-[9rem_4rem_minmax(0,1fr)]">
      <span className="mono-numbers break-words text-muted-foreground">{log.timestamp || "—"}</span>
      <span className={cn("mono-numbers", levelClass)}>{log.level}</span>
      <span className="col-span-2 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground sm:col-span-1">{log.message}</span>
    </div>
  )
}
