"use client"

import { useEffect, useState } from "react"
import { KpiRibbon } from "@/components/ui/kpi-ribbon"
import { bistSessionLabel, exchangeSessionLabel } from "@/lib/bist-session"
import { cn } from "@/lib/utils"

interface ExchangeSchedule {
  code: "BIST" | "BINANCE" | "LSE" | "NYSE" | "TSE"
  name: string
  timezone: string
  hoursLabel: string
  note: string
}

const GLOBAL_EXCHANGES: readonly ExchangeSchedule[] = [
  {
    code: "BIST",
    name: "Borsa İstanbul Pay Piyasası",
    timezone: "Europe/Istanbul",
    hoursLabel: "09:40 – 18:10 TSİ",
    note: "2026 ve 2027 resmî takvimi. Sonraki yılların tatil günleri tahminidir.",
  },
  {
    code: "BINANCE",
    name: "Binance Spot (Kripto USDT)",
    timezone: "UTC",
    hoursLabel: "7/24 Kesintisiz",
    note: "Günlük UTC mum kapanışı her gece 03:00 TSİ (00:00 UTC).",
  },
  {
    code: "LSE",
    name: "Londra Borsası (LSE)",
    timezone: "Europe/London",
    hoursLabel: "08:00 – 16:30 GMT/BST",
    note: "Hafta içi standart seans penceresi (yerel banka tatilleri hariç).",
  },
  {
    code: "NYSE",
    name: "New York (NYSE / NASDAQ)",
    timezone: "America/New_York",
    hoursLabel: "09:30 – 16:00 ET",
    note: "ABD yaz/kış saati geçişine göre TSİ karşılığı otomatik kayar.",
  },
  {
    code: "TSE",
    name: "Tokyo Borsası (TSE)",
    timezone: "Asia/Tokyo",
    hoursLabel: "09:00 – 15:30 JST",
    note: "Asya seansı; öğle arası 11:30–12:30 JST.",
  },
]

const BIST_CALENDAR: readonly {
  date: string
  dayLabel: string
  title: string
  type: "Tam Gün Tatil" | "Yarım Gün (12:30)"
}[] = [
  { date: "2026-01-01", dayLabel: "1 Ocak 2026", title: "Yılbaşı", type: "Tam Gün Tatil" },
  { date: "2026-03-19", dayLabel: "19 Mart 2026", title: "Ramazan Bayramı Arifesi", type: "Yarım Gün (12:30)" },
  { date: "2026-03-20", dayLabel: "20 Mart 2026", title: "Ramazan Bayramı (1. Gün)", type: "Tam Gün Tatil" },
  { date: "2026-04-23", dayLabel: "23 Nisan 2026", title: "Ulusal Egemenlik ve Çocuk Bayramı", type: "Tam Gün Tatil" },
  { date: "2026-05-01", dayLabel: "1 Mayıs 2026", title: "Emek ve Dayanışma Günü", type: "Tam Gün Tatil" },
  { date: "2026-05-19", dayLabel: "19 Mayıs 2026", title: "Atatürk'ü Anma, Gençlik ve Spor Bayramı", type: "Tam Gün Tatil" },
  { date: "2026-05-26", dayLabel: "26 Mayıs 2026", title: "Kurban Bayramı Arifesi", type: "Yarım Gün (12:30)" },
  { date: "2026-05-27", dayLabel: "27–29 Mayıs 2026", title: "Kurban Bayramı", type: "Tam Gün Tatil" },
  { date: "2026-07-15", dayLabel: "15 Temmuz 2026", title: "Demokrasi ve Millî Birlik Günü", type: "Tam Gün Tatil" },
  { date: "2026-10-28", dayLabel: "28 Ekim 2026", title: "Cumhuriyet Bayramı Arifesi", type: "Yarım Gün (12:30)" },
  { date: "2026-10-29", dayLabel: "29 Ekim 2026", title: "Cumhuriyet Bayramı", type: "Tam Gün Tatil" },
  { date: "2027-01-01", dayLabel: "1 Ocak 2027", title: "Yılbaşı", type: "Tam Gün Tatil" },
  { date: "2027-03-08", dayLabel: "8 Mart 2027", title: "Ramazan Bayramı Arifesi", type: "Yarım Gün (12:30)" },
  { date: "2027-03-09", dayLabel: "9–11 Mart 2027", title: "Ramazan Bayramı", type: "Tam Gün Tatil" },
  { date: "2027-04-23", dayLabel: "23 Nisan 2027", title: "Ulusal Egemenlik ve Çocuk Bayramı", type: "Tam Gün Tatil" },
  { date: "2027-05-17", dayLabel: "17–19 Mayıs 2027", title: "Kurban Bayramı ve 19 Mayıs", type: "Tam Gün Tatil" },
  { date: "2027-07-15", dayLabel: "15 Temmuz 2027", title: "Demokrasi ve Millî Birlik Günü", type: "Tam Gün Tatil" },
  { date: "2027-08-30", dayLabel: "30 Ağustos 2027", title: "Zafer Bayramı", type: "Tam Gün Tatil" },
  { date: "2027-10-28", dayLabel: "28 Ekim 2027", title: "Cumhuriyet Bayramı Arifesi", type: "Yarım Gün (12:30)" },
  { date: "2027-10-29", dayLabel: "29 Ekim 2027", title: "Cumhuriyet Bayramı", type: "Tam Gün Tatil" },
]

const CANDLE_WINDOWS: readonly { code: string; label: string; durationMs: number }[] = [
  { code: "15D", label: "15 Dakikalık Mum", durationMs: 15 * 60 * 1000 },
  { code: "30D", label: "30 Dakikalık Mum", durationMs: 30 * 60 * 1000 },
  { code: "1S", label: "1 Saatlik Mum", durationMs: 60 * 60 * 1000 },
  { code: "4S", label: "4 Saatlik Mum (UTC)", durationMs: 4 * 60 * 60 * 1000 },
  { code: "1G", label: "Günlük Mum (03:00 TSİ)", durationMs: 24 * 60 * 60 * 1000 },
]

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000))
  const days = Math.floor(totalSec / 86400)
  const hours = Math.floor((totalSec % 86400) / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  const hh = String(hours).padStart(2, "0")
  const mm = String(minutes).padStart(2, "0")
  const ss = String(seconds).padStart(2, "0")
  return days > 0 ? `${days}g ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`
}

function getCandleProgress(now: number, durationMs: number): { remainingMs: number; pct: number } {
  const elapsed = now % durationMs
  const remainingMs = durationMs - elapsed
  const pct = Math.min(100, Math.max(0, (elapsed / durationMs) * 100))
  return { remainingMs, pct }
}

function getWeeklyRemainingMs(now: number): number {
  const weekMs = 7 * 24 * 60 * 60 * 1000
  // Unix epoch 1970-01-01T00:00:00Z was Thursday; Monday 00:00 UTC offset is 4 days (345,600,000 ms).
  const mondayOffsetMs = 4 * 24 * 60 * 60 * 1000
  const elapsedSinceMonday = (now - mondayOffsetMs + weekMs) % weekMs
  return weekMs - elapsedSinceMonday
}

function evaluateExchangeStatus(
  exchange: ExchangeSchedule,
  now: number
): { open: boolean; localClock: string; statusText: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: exchange.timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value])
  )
  const localClock = `${parts.hour}:${parts.minute}:${parts.second}`
  const statusText = exchange.code === "BINANCE" ? "7/24 Açık" : exchangeSessionLabel(exchange.code, now)
  return { open: exchange.code === "BINANCE" || statusText.startsWith("Planlı seans"), localClock, statusText }
}

export function MarketSessions() {
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const bistStatus = now !== null ? bistSessionLabel(now) : "Hesaplanıyor…"
  const bistOpen = bistStatus.startsWith("Planlı seans")
  const dailyClose = now !== null ? formatCountdown(getCandleProgress(now, 24 * 60 * 60 * 1000).remainingMs) : "--:--:--"
  const fourHourClose = now !== null ? formatCountdown(getCandleProgress(now, 4 * 60 * 60 * 1000).remainingMs) : "--:--:--"
  const weeklyClose = now !== null ? formatCountdown(getWeeklyRemainingMs(now)) : "--:--:--"
  const istanbulDateIso =
    now !== null
      ? new Intl.DateTimeFormat("en-CA", {
          timeZone: "Europe/Istanbul",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(now)
      : ""

  return (
    <>
      <KpiRibbon
        className="h-auto min-h-16 [&>div]:min-h-16"
        items={[
          {
            label: "Borsa İstanbul (BIST)",
            value: bistStatus,
            tone: bistOpen ? "profit" : "neutral",
          },
          { label: "Günlük Kapanış (03:00 TSİ)", value: dailyClose },
          { label: "4 Saatlik Mum Kapanışı", value: fourHourClose },
          { label: "Haftalık Kapanış (Pzt 03:00)", value: weeklyClose },
        ]}
      />

      <section className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section className="terminal-panel min-w-0 overflow-hidden" aria-labelledby="global-sessions-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <h2 id="global-sessions-heading" className="text-xs font-semibold uppercase tracking-[0.06em] text-foreground">
              Küresel Borsa Seans Matrisi
            </h2>
            <span className="mono-numbers text-[11px] text-muted-foreground">
              {now !== null
                ? `TSİ ${new Date(now).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul" })}`
                : "Saat eşitleniyor…"}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="border-b border-border bg-base/70 text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                <tr>
                  <th className="px-3.5 py-2 text-left">Piyasa</th>
                  <th className="px-3.5 py-2 text-left">Standart Saat</th>
                  <th className="px-3.5 py-2 text-right">Yerel Saat</th>
                  <th className="px-3.5 py-2 text-right">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {GLOBAL_EXCHANGES.map((exchange) => {
                  const status =
                    now !== null
                      ? evaluateExchangeStatus(exchange, now)
                      : { open: false, localClock: "--:--:--", statusText: "Hesaplanıyor" }
                  return (
                    <tr key={exchange.code} className="transition-colors hover:bg-raised/40">
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-foreground">{exchange.name}</div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">{exchange.note}</div>
                      </td>
                      <td className="mono-numbers px-3.5 py-2.5 text-muted-foreground">
                        {exchange.hoursLabel}
                      </td>
                      <td className="mono-numbers px-3.5 py-2.5 text-right font-medium text-foreground">
                        {status.localClock}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <span
                          className={cn(
                            "signal-badge",
                            status.open ? "signal-buy" : "signal-neutral"
                          )}
                        >
                          {status.statusText}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="terminal-panel p-4" aria-labelledby="candle-countdown-heading">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
            <h2 id="candle-countdown-heading" className="text-xs font-semibold uppercase tracking-[0.06em] text-foreground">
              Standart UTC Mum Kapanış Sayaçları
            </h2>
            <span className="text-[11px] text-muted-foreground">7/24 Kripto & Alarm Turu</span>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
            Mum kapanışıyla tetiklenen teknik alarmlar ilgili periyot kapandığında kesinleşir. Aşağıdaki sayaçlar aktif UTC mumunun kalan süresini gösterir.
          </p>
          <div className="mt-3 space-y-2.5">
            {CANDLE_WINDOWS.map((windowItem) => {
              const progress =
                now !== null
                  ? getCandleProgress(now, windowItem.durationMs)
                  : { remainingMs: 0, pct: 0 }
              return (
                <div
                  key={windowItem.code}
                  className="rounded-sm border border-border bg-base px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="mono-numbers rounded-sm border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        {windowItem.code}
                      </span>
                      <span className="font-medium text-foreground">{windowItem.label}</span>
                    </div>
                    <span className="mono-numbers font-semibold text-foreground">
                      {now !== null ? formatCountdown(progress.remainingMs) : "--:--:--"}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${progress.pct.toFixed(1)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </section>

      <section className="terminal-panel overflow-hidden" aria-labelledby="bist-holidays-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <h2 id="bist-holidays-heading" className="text-xs font-semibold uppercase tracking-[0.06em] text-foreground">
            2026–2027 Borsa İstanbul Resmî Tatil ve Yarım Gün Takvimi
          </h2>
          <span className="text-[11px] text-muted-foreground">
            Sürekli işlem 10:00–18:00, yarım gün 10:00–12:30 TSİ. Kapanış işlemleri 10 dakika sürer.
          </span>
        </div>
        <div className="grid gap-px bg-border/50 sm:grid-cols-2 lg:grid-cols-3">
          {BIST_CALENDAR.map((item) => {
            const until = ({ "2026-05-27": "2026-05-29", "2027-03-09": "2027-03-11",
              "2027-05-17": "2027-05-19" } as Record<string, string>)[item.date] ?? item.date
            const passed = istanbulDateIso !== "" && until < istanbulDateIso
            return (
              <div
                key={item.date}
                className={cn(
                  "flex flex-col justify-between gap-2 bg-surface p-3.5",
                  passed && "opacity-70"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="mono-numbers text-xs font-semibold text-foreground">
                    {item.dayLabel}
                  </span>
                  <span
                    className={cn(
                      "rounded-sm border px-1.5 py-0.5 text-[10px] font-medium",
                      item.type === "Yarım Gün (12:30)"
                        ? "border-warning/40 bg-warning/10 text-warning"
                        : "border-border bg-base text-muted-foreground"
                    )}
                  >
                    {item.type}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{item.title}</span>
                  {istanbulDateIso !== "" ? (
                    <span className="text-[10px] text-muted-foreground">
                      {passed ? "Tamamlandı" : item.date <= istanbulDateIso ? "Bugün" : "Planlı"}
                    </span>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </>
  )
}
