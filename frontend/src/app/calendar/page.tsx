"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { MarketSessions } from "@/components/calendar/market-sessions"
import { PageShell } from "@/components/ui/page-shell"
import { API_BASE_URL, fetchApi } from "@/lib/api/core"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import { exchangeSessionLabel } from "@/lib/bist-session"

interface Release {
  day: string
  scheduled_at: string | null
  country: "TR" | "US"
  name: string
  agency: string
  source: string
  importance: "high" | "medium" | "low"
}
interface Schedule {
  verified_on: string
  supplemental_status: "unconfigured" | "outside_window" | "unavailable" | "available"
  events: Release[]
}
const displayTime = new Intl.DateTimeFormat("tr-TR", {timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit"})
const istanbulDate = new Intl.DateTimeFormat("sv-SE", {timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit"})
const displayDay = (iso: string) => iso.split("-").reverse().join(".")
const importanceLabels = { high: "Yüksek", medium: "Orta", low: "Düşük" }
const field = "grid min-w-0 gap-1.5 text-xs font-medium"
const control = "h-11 w-full min-w-0 rounded-sm border border-input bg-input px-2.5 text-base focus-visible:border-ring focus-visible:outline-none sm:text-sm"

function NextRelease({events}: {events: Release[]}) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const update = () => setNow(Date.now())
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [])
  if (now === null) return null
  const next = events.reduce<Release | undefined>((nearest, event) => {
    const time = Date.parse(event.scheduled_at ?? "")
    if (!(time > now)) return nearest
    if (!nearest?.scheduled_at || time < Date.parse(nearest.scheduled_at)) return event
    return nearest
  }, undefined)
  if (!next?.scheduled_at) return <p className="text-xs text-muted-foreground">Bu seçimde saati belli yaklaşan duyuru yok.</p>
  const remaining = Math.ceil((Date.parse(next.scheduled_at) - now) / 1000)
  const days = Math.floor(remaining / 86400)
  const clock = [Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60]
    .map(part => String(part).padStart(2, "0")).join(":")
  return <p className="text-sm">{next.name} için <span className="font-mono tabular-nums">{days} gün {clock}</span></p>
}

function SessionHours() {
  const [now, setNow] = useState(0)
  useEffect(() => {
    const update = () => setNow(Date.now())
    update()
    const timer = window.setInterval(update, 15_000)
    return () => window.clearInterval(timer)
  }, [])
  return <section aria-labelledby="market-hours" className="space-y-2 border border-border bg-surface p-4">
    <h2 id="market-hours" className="text-sm font-semibold">Planlı pay piyasası seansları</h2>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {(["BIST", "LSE", "NYSE", "TSE"] as const).map(exchange =>
        <div key={exchange} className="border-t border-border pt-2">
          <strong className="text-sm">{exchange === "NYSE" ? "NYSE / Nasdaq" : exchange}</strong>
          <p className="text-xs text-muted-foreground">{exchangeSessionLabel(exchange, now)}</p>
          {exchange === "BIST" && now > 0 && istanbulDate.format(now) >= "2027-01-01" &&
            <p className="mt-1 text-xs text-muted-foreground">Tatil günleri tahmini</p>}
        </div>)}
    </div>
  </section>
}

export default function CalendarPage() {
  const { allowed, sessionKey } = usePrivateMarket()
  const [showSessions, setShowSessions] = useState(false)
  return <PageShell label="Takvim" title="Ekonomik takvim">
    <SessionHours/>
    {allowed ? <CalendarReleases key={sessionKey} sessionKey={sessionKey}/> :
      <Link href="/login?next=%2Fcalendar" className="inline-flex min-h-11 items-center self-start text-sm underline">
        Duyuruları görmek için yönetici girişi yap
      </Link>}
    <details className="min-w-0 space-y-3 border border-border bg-surface p-4" onToggle={event => setShowSessions(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold">Küresel seans tablosu, mum sayaçları ve tatiller</summary>
      {showSessions && <MarketSessions />}
    </details>
  </PageShell>
}

function CalendarReleases({ sessionKey }: { sessionKey: string }) {
  const [country, setCountry] = useState("")
  const [importance, setImportance] = useState("")
  const [start, setStart] = useState(() => istanbulDate.format(new Date()))
  const [end, setEnd] = useState("")
  const invalid = Boolean(start && end && start > end)
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries({country, importance, start, end})) {
    if (value) params.set(key, value)
  }
  const search = params.toString()
  const query = useQuery({
    queryKey: ["official-calendar", sessionKey, search],
    queryFn: ({signal}) => fetchApi<Schedule>(`${API_BASE_URL}/calendar${search ? "?" + search : ""}`, {signal}),
    enabled: !invalid,
    staleTime: 300_000,
    refetchInterval: 300_000,
    refetchIntervalInBackground: false,
    retry: false,
  })
  function resetFilters(day: string) {
    setCountry("")
    setImportance("")
    setStart(day)
    setEnd("")
  }
  return <section className="min-w-0 space-y-4 border border-border bg-surface p-4" aria-labelledby="calendar-releases">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="calendar-releases" className="text-sm font-semibold">Ekonomik duyurular</h2>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={() => resetFilters(istanbulDate.format(Date.now()))}>Bugünden itibaren</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => resetFilters("")}>Tüm kayıtlar</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={invalid || query.isFetching}
          onClick={() => void query.refetch()}>{query.isFetching ? "Yenileniyor…" : "Yenile"}</Button>
      </div>
    </div>
    <div className="grid gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4">
      <label className={field}>Ülke <select className={control} value={country} onChange={e => setCountry(e.target.value)}>
        <option value="">Tümü</option><option value="TR">Türkiye</option><option value="US">ABD</option>
      </select></label>
      <label className={field}>Önem <select className={control} value={importance} onChange={e => setImportance(e.target.value)}>
        <option value="">Tümü</option><option value="high">Yüksek</option><option value="medium">Orta</option><option value="low">Düşük</option>
      </select></label>
      <label className={field}>Başlangıç <input className={control} type="date" value={start} max={end || undefined} onChange={e => setStart(e.target.value)}/></label>
      <label className={field}>Bitiş <input className={control} type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)}/></label>
    </div>
    {query.isError && !invalid && <p role="alert" className="text-sm text-loss">
      {query.data ? "Takvim yenilenemedi. Bu seçim için son alınan kayıtlar gösteriliyor." : "Takvim alınamadı. Yenile düğmesiyle tekrar deneyin."}
    </p>}
    {invalid ? <p role="alert" className="text-sm text-loss">Başlangıç tarihi bitiş tarihinden sonra olamaz.</p> :
      query.data ? <>
        <p className="text-xs text-muted-foreground">Resmî takvim verisi · Kaynak kontrolü {displayDay(query.data.verified_on)} · Tarih ve saat TSİ</p>
        {query.data.supplemental_status === "available" && <p className="text-xs text-muted-foreground">Ek akış: Finnhub</p>}
        {query.data.supplemental_status === "unavailable" && <p role="status" className="text-xs text-muted-foreground">Ek Finnhub akışına ulaşılamadı. Resmî duyurular gösteriliyor.</p>}
        <NextRelease events={query.data.events}/>
        {query.data.events.length === 0 ? <p className="text-sm">Bu seçim için kayıtlı duyuru yok.</p> :
          <div className="overflow-x-auto rounded-sm border border-border focus-visible:outline-2 focus-visible:-outline-offset-2" tabIndex={0}
            role="region" aria-label="Duyuru tablosu">
            <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="bg-raised"><tr>{["Tarih", "Saat", "Ülke", "Duyuru", "Önem", "Kaynak"].map(label => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr></thead>
            <tbody>{query.data.events.map(event => <tr key={JSON.stringify([event.day, event.country, event.agency, event.name, event.scheduled_at])} className="border-t border-border">
              <td className="whitespace-nowrap px-3 py-2 tabular-nums"><time dateTime={event.day}>{displayDay(event.day)}</time></td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums">{event.scheduled_at && Number.isFinite(Date.parse(event.scheduled_at)) ?
                <time dateTime={event.scheduled_at}>{displayTime.format(new Date(event.scheduled_at))}</time> : "Saat belirtilmedi"}</td>
              <td className="px-3 py-2">{event.country === "TR" ? "Türkiye" : "ABD"}</td><td className="px-3 py-2">{event.name}</td>
              <td className="px-3 py-2">{importanceLabels[event.importance] ?? "—"}</td>
              <td className="px-3 py-2"><a href={event.source} rel="noreferrer" target="_blank" className="underline">{event.agency}</a></td>
            </tr>)}</tbody>
          </table></div>}
      </> : !query.isError && <p role="status" className="text-sm text-muted-foreground">Takvim yükleniyor…</p>}
  </section>
}
