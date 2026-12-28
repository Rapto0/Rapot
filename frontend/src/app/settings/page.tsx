"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AlarmSoundSetting } from "@/components/alarms/alarm-sound-setting"
import { ActionDialog } from "@/components/ui/action-dialog"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/ui/page-shell"
import { cleanupLegacyBrowserSettings, type LegacySettingsCleanupResult } from "@/lib/browser-preferences"
import { TerminalSettings } from "@/components/terminal-settings"
import { drawingBackup, drawingInventory, DRAWING_PREFIX } from "@/lib/drawing-backup"
import { TERMINAL_KEY } from "@/lib/terminal-preferences"
import { ALARM_SOUND_KEY } from "@/lib/alarm-sound"
import { useSession } from "@/lib/hooks/use-session"
import { exportBrowserPreferences, inspectBrowserPreferences, MANAGED_BROWSER_KEYS, type LocalPreferenceItem } from "@/lib/managed-browser-preferences"

const MODULE_SHORTCUTS: readonly { href: string; title: string; subtitle: string }[] = [
  { href: "/alarms", title: "Sunucu Alarm Merkezi", subtitle: "7/24 kalıcı kurallar ve Telegram teslimi" },
  { href: "/scanner", title: "RSI Takipçisi", subtitle: "16 zaman dilimli çoklu sembol matrisi" },
  { href: "/chart", title: "Gelişmiş Grafik", subtitle: "Çoklu gösterge, çizim ve alarm taslağı" },
  { href: "/ai", title: "Manuel AI ve Strateji", subtitle: "Teknik-haber sentezi ve 5 periyot matrisi" },
  { href: "/research", title: "Araştırma Arşivi", subtitle: "Kayıtlı çalışma şablonları ve JSON dışa aktarma" },
  { href: "/health", title: "Sistem Sağlığı", subtitle: "API, alarm motoru ve tanılama log konsolu" },
]

export default function SettingsPage() {
  const session = useSession()
  const [cleanup, setCleanup] = useState<LegacySettingsCleanupResult | null>(null)
  const [items, setItems] = useState<LocalPreferenceItem[]>(() =>
    MANAGED_BROWSER_KEYS.map(item => ({ ...item, status: "pending" }))
  )
  const [resetTarget, setResetTarget] = useState<LocalPreferenceItem | null>(null)
  const [notice, setNotice] = useState("")
  const [exporting, setExporting] = useState(false)
  const owner = session?.user.is_admin && !session.user.disabled ? session.user.username : ""
  const [hasDrawings, setHasDrawings] = useState(false)
  const [alarmPreferenceVersion, setAlarmPreferenceVersion] = useState(0)

  useEffect(() => {
    const refresh = () => {
      setItems(inspectBrowserPreferences())
      try { setHasDrawings(!!owner && drawingInventory(window.localStorage, owner).entries.length > 0) }
      catch { setHasDrawings(false) }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(DRAWING_PREFIX) || MANAGED_BROWSER_KEYS.some(item => item.key === event.key)) refresh()
    }
    setCleanup(cleanupLegacyBrowserSettings())
    refresh()
    window.addEventListener("storage", onStorage)
    window.addEventListener("focus", refresh)
    return () => {
      window.removeEventListener("storage", onStorage)
      window.removeEventListener("focus", refresh)
    }
  }, [owner])

  const exportLocalPreferences = async () => {
    setExporting(true)
    setNotice("")
    try {
      const { preferences, skipped, unreadable } = await exportBrowserPreferences(window.localStorage)
      const inventory = owner ? drawingInventory(window.localStorage, owner) : { entries: [], skipped: 0 }
      if (!Object.keys(preferences).length && !inventory.entries.length) {
        setNotice(unreadable ? "Tarayıcıdaki kayıtlar okunamadı." : "Dışa aktarılabilir tercih bulunamadı.")
        return
      }
      const payload = { exportedAt: new Date().toISOString(), preferences, drawingBackup: drawingBackup(inventory.entries, owner) }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = "rapot-tarayici-tercihleri.json"
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(inventory.skipped || skipped || unreadable ? "JSON dosyası hazırlandı. Okunamayan veya geçersiz tercihler atlandı." : "Tercihler JSON dosyasına aktarıldı.")
    } catch {
      setNotice("Tercihler dışa aktarılamadı.")
    } finally {
      setExporting(false)
    }
  }

  const confirmReset = () => {
    if (!resetTarget) return
    try {
      window.localStorage.removeItem(resetTarget.key)
      if (resetTarget.key === TERMINAL_KEY) document.documentElement.dataset.density = "standard"
      if (resetTarget.key === ALARM_SOUND_KEY || resetTarget.key === TERMINAL_KEY) setAlarmPreferenceVersion(version => version + 1)
      setNotice(`${resetTarget.label} bu tarayıcıda sıfırlandı.`)
    } catch {
      setNotice("Tarayıcı depolaması güncellenemedi.")
    }
    setResetTarget(null)
    setItems(inspectBrowserPreferences())
  }

  return (
    <PageShell
      label="Ayarlar"
      title="Site ayarları ve tarayıcı tercihleri"
      description="Hesap, bildirimler ve bu tarayıcıdaki tercihler."
      width="narrow"
    >
      <section className="border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Oturum durumu</h2>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          {session
            ? `Etkin hesap: ${session.user.username} (${session.user.is_admin ? "Yönetici" : "Standart kullanıcı"}). Oturum bitişi: ${new Date(session.expiresAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} (İstanbul).`
            : "Şu anda etkin yönetici oturumu bulunmuyor."}
        </p>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          Sunucu oturumu HttpOnly çerezle, değişiklik istekleri CSRF belirteciyle, canlı bağlantılar kısa ömürlü WebSocket biletiyle doğrulanır.
        </p>
        {!session ? (
          <Link href="/login?next=%2Fsettings" className="mt-2 inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4">
            Yönetici girişi yap
          </Link>
        ) : null}
      </section>

      {owner && <TerminalSettings key={owner + ":" + alarmPreferenceVersion} owner={owner} refresh={() => {
        setItems(inspectBrowserPreferences())
        setHasDrawings(drawingInventory(window.localStorage, owner).entries.length > 0)
      }} />}
      {session?.user.is_admin && !session.user.disabled && <section className="space-y-2 border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Alarm bildirimleri</h2>
        <AlarmSoundSetting key={alarmPreferenceVersion} onChange={() => setItems(inspectBrowserPreferences())} />
      </section>}

      <section className="border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Veri kaynakları ve çalışma alanları</h2>
        <div className="flex flex-wrap gap-4">
          <Link href="/health#data-sources-heading" className="inline-flex min-h-11 items-center text-xs text-primary underline">Veri kaynaklarının durumunu gör</Link>
          <Link href="/research" className="inline-flex min-h-11 items-center text-xs text-primary underline">Araştırma şablonlarını aç</Link>
          <Link href="/ai" className="inline-flex min-h-11 items-center text-xs text-primary underline">AI analizini aç</Link>
        </div>
        {cleanup?.status === "blocked" ? (
          <p role="alert" className="mt-3 text-xs leading-5 text-loss">
            Eski bağlantı bilgileri için tarayıcı temizliği tamamlanamadı. Tarayıcı depolama izinlerini kontrol edip sayfayı yenileyin.
          </p>
        ) : null}
      </section>

      <section className="border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Sunucu alarmları</h2>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          Kendi sembol, gösterge ve eşik kurallarınızı alarm merkezinde yönetebilirsiniz.
          Sunucu alarm servisi çalışırken bu kurallar tarayıcı kapalı olsa da değerlendirilir.
          Telegram bildirimi varsayılan olarak kapalıdır; her alarm için kendiniz açabilirsiniz.
          Bildirim hedefi sunucu yapılandırmasından gelir; bağlantı bilgileri burada görüntülenmez.
        </p>
        <Link href="/alarms" className="mt-2 inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4">
          Sunucu alarm merkezini aç
        </Link>
      </section>

      <section className="space-y-3 border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Bu tarayıcıdaki tercihler</h2>
          <Button type="button" variant="outline" size="sm" className="min-h-11 text-xs" disabled={exporting || (!hasDrawings && !items.some(item => item.status === "stored"))}
            onClick={() => void exportLocalPreferences()}>
            {exporting ? "Hazırlanıyor…" : "Tercihleri dışa aktar (JSON)"}
          </Button>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Bu listedeki tercihleri tek tek sıfırlayabilir veya dosyaya aktarabilirsin. Grafik çizimlerinin yedeği etkin hesapla eşleştirilir.
          Sunucu izleme listeleri ve alarmlar hesabına bağlıdır.
        </p>
        {notice ? <p role="status" className="border border-border bg-base p-2.5 text-xs text-foreground">{notice}</p> : null}
        <ul className="divide-y divide-border border border-border bg-base">
          {items.map(item => (
            <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{item.label}</p>
                <p className="text-muted-foreground">{item.description}</p>
                <p className="mono-numbers mt-0.5 text-[11px] text-muted-foreground">
                  {item.status === "stored" ? `Kayıtlı (${item.length?.toLocaleString("tr-TR")} karakter)`
                    : item.status === "blocked" ? "Depolama okunamıyor" : item.status === "pending" ? "Kontrol ediliyor…" : "Kayıt yok"}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 text-xs"
                aria-label={`${item.label} tercihini sıfırla`}
                disabled={item.status !== "stored"}
                onClick={() => setResetTarget(item)}
              >
                Sıfırla
              </Button>
            </li>
          ))}
        </ul>
        <Link href="/scanner" className="inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4">
          Hisse ve kripto takipçisini aç
        </Link>
      </section>

      <section className="space-y-3 border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Modüller</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {MODULE_SHORTCUTS.map(item => <Link key={item.href} href={item.href} className="space-y-1 rounded-sm border border-border bg-base p-3 hover:bg-raised">
            <span className="block text-sm font-medium">{item.title}</span>
            <span className="block text-xs text-muted-foreground">{item.subtitle}</span>
          </Link>)}
        </div>
      </section>
      <ActionDialog
        open={Boolean(resetTarget)}
        title="Yerel tercihi sıfırla"
        description={resetTarget ? `"${resetTarget.label}" bu tarayıcıdan silinecek. Sunucu alarmları ve sunucu listeleri etkilenmez.` : undefined}
        confirmLabel="Sıfırla"
        cancelLabel="Vazgeç"
        variant="danger"
        onCancel={() => setResetTarget(null)}
        onConfirm={confirmReset}
      />
    </PageShell>
  )
}
