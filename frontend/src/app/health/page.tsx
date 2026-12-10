"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { fetchLogs } from "@/lib/api/client"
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

  const {
    data: logs,
    isLoading: logsLoading,
    isError: logsError,
    error: logsErrorObj,
    refetch: refetchLogs,
    isFetching: logsFetching,
  } = useQuery({
    queryKey: ["logs", ...identity],
    queryFn: () => fetchLogs(120),
    enabled: allowed,
    refetchInterval: logsPaused ? false : 15_000,
    refetchIntervalInBackground: false,
  })

  const logCounts = useMemo(() => {
    let errors = 0
    let warnings = 0
    let infos = 0
    for (const entry of logs ?? []) {
      const lvl = (entry.level || "").toUpperCase()
      if (lvl === "ERROR" || lvl === "CRITICAL") errors += 1
      else if (lvl === "WARNING" || lvl === "WARN") warnings += 1
      else if (lvl === "INFO") infos += 1
    }
    return { errors, warnings, infos }
  }, [logs])

  const filteredLogs = useMemo(() => {
    const query = logSearch.trim().toLocaleLowerCase("tr-TR")
    return (logs ?? []).filter((entry) => {
      const level = (entry.level || "").toUpperCase()
      if (logLevel === "ERROR" && level !== "ERROR" && level !== "CRITICAL") return false
      if (logLevel === "WARNING" && level !== "WARNING" && level !== "WARN") return false
      if (logLevel === "INFO" && level !== "INFO") return false
      if (query && !`${entry.level} ${entry.message} ${entry.timestamp}`.toLocaleLowerCase("tr-TR").includes(query)) {
        return false
      }
      return true
    })
  }, [logs, logLevel, logSearch])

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
    URL.revokeObjectURL(url)
  }

  if (!allowed) {
    return (
      <PageShell label="Sağlık" title="Sistem sağlığı" description="API ve sunucu alarm motorunun durumu.">
        <section className="terminal-panel space-y-3 p-5">
          <p className="text-sm text-muted-foreground">Bu ekran yönetici oturumu gerektirir.</p>
          <Link href="/login?next=%2Fhealth" className="inline-flex min-h-10 items-center text-sm text-primary underline underline-offset-4">
            Giriş yap
          </Link>
        </section>
      </PageShell>
    )
  }

  return (
    <PageShell
      label="Sağlık ve Telemetri"
      title="Sistem sağlığı"
      description="Ana API, altyapı bileşenleri, veri kaynakları, sunucu alarm motoru ve tanılama kayıtları."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "signal-badge",
              health.apiState === "connected"
                ? "signal-buy"
                : health.apiState === "error"
                  ? "signal-sell"
                  : "signal-neutral"
            )}
          >
            API: {health.label}
          </span>
          <span
            className={cn(
              "signal-badge",
              alarms.tone === "profit"
                ? "signal-buy"
                : alarms.tone === "loss"
                  ? "signal-sell"
                  : "signal-neutral"
            )}
          >
            Motor: {alarms.label}
          </span>
        </div>
      }
    >
      <KpiRibbon
        items={[
          { label: "API", value: health.label, tone: health.tone },
          { label: "Veritabanı", value: health.database },
          { label: "Realtime servisi", value: health.realtime },
          { label: "API çalışma süresi", value: health.uptime },
        ]}
      />
      <p className="text-xs text-muted-foreground">
        Son başarılı API sorgusu <MeasurementTime value={health.lastMeasuredAt} />
      </p>

      <section className="grid gap-3 xl:grid-cols-2">
        <section className="terminal-panel space-y-3 p-4" aria-labelledby="data-sources-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <h2 id="data-sources-heading" className="text-sm font-semibold text-foreground">
              Veri kaynakları ve akış matrisi
            </h2>
            <Link href="/scanner" className="text-xs font-medium text-primary underline underline-offset-4">
              RSI takipçisini aç
            </Link>
          </div>

          <dl className="grid gap-2.5 text-xs sm:grid-cols-2">
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Kripto fiyat ve mum kaynağı</dt>
              <dd className="mt-1 font-semibold text-foreground">Binance</dd>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Spot USDT canlı akış ve geçmiş mumlar</p>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">BIST canlı veri ve özel göstergeler</dt>
              <dd className="mt-1 font-semibold text-foreground">
                Veri kaynağı yapılandırılmadı <BistSessionStatus />
              </dd>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Canlı BIST yayını bekleniyor</p>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">İsteğe bağlı günlük özet ve grafik</dt>
              <dd className="mt-1 font-semibold text-foreground">Gecikmeli günlük veri (Opt-in)</dd>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Ana Sayfa ve Grafikte yalnız açık seçildiğinde</p>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Oturum ve gerçek zamanlı kanal</dt>
              <dd className="mt-1 font-semibold text-foreground">HttpOnly Çerez · 30 sn WS Bileti</dd>
              <p className="mt-0.5 text-[11px] text-muted-foreground">CSRF korumalı yönetici erişimi</p>
            </div>
          </dl>
        </section>

        <section className="terminal-panel space-y-3 p-4" aria-labelledby="alarm-runtime-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <h2 id="alarm-runtime-heading" className="text-sm font-semibold text-foreground">
              Sunucu alarm motoru
            </h2>
            <span
              className={cn(
                "signal-badge",
                alarms.tone === "profit"
                  ? "signal-buy"
                  : alarms.tone === "loss"
                    ? "signal-sell"
                    : "signal-neutral"
              )}
            >
              {alarms.label}
            </span>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            API bağlantısı ve alarm motoru ayrı kontrol edilir. Motorun çalışması, bütün fiyatların güncel veya bütün kuralların kontrol edilmiş olduğu anlamına gelmez.
          </p>
          <dl className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Son başarılı alarm durumu sorgusu</dt><dd><MeasurementTime value={alarms.lastMeasuredAt} /></dd>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Son kontrol turu</dt>
              <dd className="mono-numbers mt-0.5 font-medium text-foreground">
                {alarms.lastCycle === null
                  ? "—"
                  : new Date(alarms.lastCycle).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}
              </dd>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Son kontrol turunun süresi</dt>
              <dd className="mono-numbers mt-0.5 font-medium text-foreground">
                {formatDuration(alarms.lastCycleDuration, "ms")}
              </dd>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Bekleyen bildirim</dt>
              <dd className="mono-numbers mt-0.5 font-medium text-foreground">
                {alarms.pendingDeliveries ?? "—"}
              </dd>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5 sm:col-span-2">
              <dt className="text-muted-foreground">Telegram bağlantısı</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {alarms.telegramConfigured === null
                  ? "Bilinmiyor"
                  : alarms.telegramConfigured
                    ? "Tanımlı"
                    : "Tanımlı değil"}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-muted-foreground">
              Telegram yalnız kendi alarmınızda bildirim seçeneğini açtığınızda kullanılır.
            </p>
            <Link href="/alarms" className="text-xs font-medium text-primary underline underline-offset-4">
              Alarm merkezini aç
            </Link>
          </div>
        </section>
      </section>

      <section className="grid min-h-0 flex-1 gap-3">
        <div className="terminal-panel min-h-[420px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="label-uppercase">Sistem Log Konsolu</span>
              <span className="mono-numbers rounded-sm border border-border bg-base px-2 py-0.5 text-[11px] text-muted-foreground">
                {filteredLogs.length} / {logs?.length ?? 0} satır
              </span>
              <span className="mono-numbers text-[11px] text-loss">Hata: {logCounts.errors}</span>
              <span className="mono-numbers text-[11px] text-warning">Uyarı: {logCounts.warnings}</span>
              <span className="mono-numbers text-[11px] text-muted-foreground">Bilgi: {logCounts.infos}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1" role="group" aria-label="Log seviyesi filtresi">
                {LEVEL_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={logLevel === option.value}
                    onClick={() => setLogLevel(option.value)}
                    className={cn(
                      "min-h-8 rounded-sm border px-2.5 text-xs transition-colors",
                      logLevel === option.value
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border text-muted-foreground hover:bg-raised"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <Input
                type="search"
                aria-label="Loglarda ara"
                placeholder="Log ara…"
                value={logSearch}
                onChange={(event) => setLogSearch(event.target.value)}
                className="min-h-9 w-44 text-base sm:min-h-8 sm:text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-8 text-xs"
                disabled={filteredLogs.length === 0}
                onClick={exportLogsText}
              >
                Log indir (.log)
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-8 text-xs"
                aria-pressed={logsPaused}
                onClick={() => setLogsPaused((value) => !value)}
              >
                {logsPaused ? "Akışı sürdür" : "Duraklat"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-8 text-xs"
                onClick={() => void refetchLogs()}
                disabled={logsFetching}
              >
                {logsFetching ? "Yenileniyor..." : "Yenile"}
              </Button>
            </div>
          </div>

          <div className="max-h-[520px] overflow-auto bg-base p-2">
            {logsLoading ? (
              <div className="px-2 py-6 text-center text-xs text-muted-foreground">Yükleniyor...</div>
            ) : null}

            {!logsLoading && logsError ? (
              <div className="space-y-2 px-2 py-6 text-center">
                <div className="text-xs text-loss">Loglar yüklenemedi.</div>
                {logsErrorObj instanceof Error ? (
                  <div className="text-[11px] text-muted-foreground">{logsErrorObj.message}</div>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => void refetchLogs()}
                  disabled={logsFetching}
                >
                  {logsFetching ? "Yenileniyor..." : "Tekrar dene"}
                </Button>
              </div>
            ) : null}

            {!logsLoading && !logsError && filteredLogs.length === 0 ? (
              <div className="px-2 py-6 text-center text-xs text-muted-foreground">
                {logs && logs.length > 0 ? "Filtreye uyan log satırı yok." : "Log bulunamadı."}
              </div>
            ) : null}

            {!logsLoading &&
              !logsError &&
              filteredLogs.map((log, index) => (
                <LogLine key={`${log.timestamp}-${index}`} log={log} />
              ))}
          </div>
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
  const normalizedLevel = (log.level || "INFO").toUpperCase()
  const levelClass =
    normalizedLevel === "ERROR" || normalizedLevel === "CRITICAL"
      ? "border-loss/40 bg-loss/10 text-loss"
      : normalizedLevel === "WARNING" || normalizedLevel === "WARN"
        ? "border-warning/40 bg-warning/10 text-warning"
        : "border-border bg-surface text-muted-foreground"

  const date = new Date((log.timestamp || "").replace(" ", "T"))
  const timeLabel = Number.isNaN(date.getTime())
    ? log.timestamp || "--"
    : date.toLocaleTimeString("tr-TR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })

  return (
    <div className="grid grid-cols-[78px_76px_1fr] items-start gap-2.5 border-b border-border/40 px-2.5 py-1.5 text-[11px] transition-colors last:border-b-0 hover:bg-raised/40">
      <span className="mono-numbers text-muted-foreground">{timeLabel}</span>
      <span className={cn("mono-numbers inline-flex justify-center rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold", levelClass)}>
        {log.level}
      </span>
      <span className="break-words text-foreground">{log.message}</span>
    </div>
  )
}
