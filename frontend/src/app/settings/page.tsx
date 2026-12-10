"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ActionDialog } from "@/components/ui/action-dialog"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/ui/page-shell"
import { cleanupLegacyBrowserSettings, type LegacySettingsCleanupResult } from "@/lib/browser-preferences"
import { useSession } from "@/lib/hooks/use-session"
import { RSI_COLUMNS_STORAGE_KEY } from "@/lib/rsi-tracker"

interface LocalPreferenceItem {
  key: string
  label: string
  description: string
  scope: string
  bytes: number
  present: boolean
}

const MANAGED_BROWSER_KEYS = [
  {
    key: RSI_COLUMNS_STORAGE_KEY,
    label: "RSI takipçisi sütunları",
    description: "Takipçi tablosunda seçili RSI zaman dilimleri ve sütun düzeni.",
    scope: "/scanner",
  },
  {
    key: "rapot.dashboard.indicators.v1",
    label: "Grafik gösterge ayarları",
    description: "Gelişmiş grafikte açık tutulan teknik göstergeler ve parametreleri.",
    scope: "/chart",
  },
  {
    key: "rapot.chart.drawings.v1",
    label: "Grafik çizim katmanları",
    description: "Sembol bazlı yatay destek/direnç çizgileri ve yerel grafik notları.",
    scope: "/chart",
  },
  {
    key: "rapot.dashboard.watchlists.v1",
    label: "Eski yerel izleme listeleri",
    description: "Sunucu listelerinden bağımsız tarayıcı tabanlı izleme listeleri.",
    scope: "/chart",
  },
  {
    key: "rapot.dashboard.watchlist-alarms.v1",
    label: "Eski yerel alarmlar",
    description: "Yalnız tarayıcı sekmesi açıkken çalışan eski yerel kurallar.",
    scope: "/alarms/local",
  },
] as const

const MODULE_SHORTCUTS: readonly { href: string; title: string; subtitle: string }[] = [
  { href: "/alarms", title: "Sunucu Alarm Merkezi", subtitle: "7/24 kalıcı kurallar ve Telegram teslimi" },
  { href: "/scanner", title: "RSI Takipçisi", subtitle: "16 zaman dilimli çoklu sembol matrisi" },
  { href: "/chart", title: "Gelişmiş Grafik", subtitle: "Çoklu gösterge, çizim ve alarm taslağı" },
  { href: "/ai", title: "Manuel AI ve Strateji", subtitle: "Teknik-haber sentezi ve 5 periyot matrisi" },
  { href: "/research", title: "Araştırma Arşivi", subtitle: "Kayıtlı çalışma şablonları ve JSON dışa aktarma" },
  { href: "/health", title: "Sistem Sağlığı", subtitle: "API, alarm motoru ve tanılama log konsolu" },
]

function inspectBrowserKeys(): LocalPreferenceItem[] {
  if (typeof window === "undefined") {
    return MANAGED_BROWSER_KEYS.map((item) => ({ ...item, bytes: 0, present: false }))
  }
  return MANAGED_BROWSER_KEYS.map((item) => {
    try {
      const raw = window.localStorage.getItem(item.key)
      return { ...item, bytes: raw ? raw.length : 0, present: raw !== null }
    } catch {
      return { ...item, bytes: 0, present: false }
    }
  })
}

export default function SettingsPage() {
  const session = useSession()
  const [cleanup, setCleanup] = useState<LegacySettingsCleanupResult | null>(null)
  const [items, setItems] = useState<LocalPreferenceItem[]>(() =>
    MANAGED_BROWSER_KEYS.map((item) => ({ ...item, bytes: 0, present: false }))
  )
  const [resetTarget, setResetTarget] = useState<LocalPreferenceItem | null>(null)
  const [notice, setNotice] = useState("")

  useEffect(() => {
    setCleanup(cleanupLegacyBrowserSettings())
    setItems(inspectBrowserKeys())
  }, [])

  const presentCount = items.filter((item) => item.present).length
  const totalCharacters = items.reduce((sum, item) => sum + item.bytes, 0)

  const exportLocalPreferences = () => {
    const payload: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      preferences: {},
    }
    const prefs: Record<string, unknown> = {}
    for (const item of MANAGED_BROWSER_KEYS) {
      try {
        const raw = window.localStorage.getItem(item.key)
        if (raw !== null) {
          try {
            prefs[item.key] = JSON.parse(raw)
          } catch {
            prefs[item.key] = raw
          }
        }
      } catch {
        /* Ignore unreadable keys. */
      }
    }
    payload.preferences = prefs
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "rapot-tarayici-tercihleri.json"
    link.click()
    URL.revokeObjectURL(url)
    setNotice(
      "Tarayıcı tercihleri JSON olarak indirildi (kimlik bilgileri veya sunucu sırları içermez)."
    )
  }

  const confirmReset = () => {
    if (!resetTarget) return
    try {
      window.localStorage.removeItem(resetTarget.key)
      setNotice(`${resetTarget.label} bu tarayıcıdan temizlendi. Sunucu verileri etkilenmedi.`)
    } catch {
      setNotice("Tarayıcı depolaması güncellenemedi.")
    }
    setResetTarget(null)
    setItems(inspectBrowserKeys())
  }

  return (
    <PageShell
      label="Ayarlar ve Mimari"
      title="Site ayarları ve tarayıcı tercihleri"
      description="Oturum güvenliği, sunucu tarafından yönetilen yapılandırma sınırları ve bu tarayıcıdaki yerel tercihler."
    >
      <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="terminal-panel px-3.5 py-2.5">
          <div className="label-uppercase">Oturum Hesabı</div>
          <div className="mono-numbers mt-1 text-sm font-semibold text-foreground">
            {session
              ? `${session.user.username} (${session.user.is_admin ? "Yönetici" : "Kullanıcı"})`
              : "Misafir Görünümü"}
          </div>
        </div>
        <div className="terminal-panel px-3.5 py-2.5">
          <div className="label-uppercase">Oturum Güvenliği</div>
          <div className="mono-numbers mt-1 text-sm font-semibold text-profit">
            HttpOnly · CSRF · WS Bileti
          </div>
        </div>
        <div className="terminal-panel px-3.5 py-2.5">
          <div className="label-uppercase">Etkin Yerel Anahtar</div>
          <div className="mono-numbers mt-1 text-sm font-semibold text-foreground">
            {presentCount} / {items.length}
          </div>
        </div>
        <div className="terminal-panel px-3.5 py-2.5">
          <div className="label-uppercase">Yerel Veri Boyutu</div>
          <div className="mono-numbers mt-1 text-sm font-semibold text-foreground">
            {totalCharacters.toLocaleString("tr-TR")} karakter
          </div>
        </div>
      </section>

      <section className="grid gap-3 xl:grid-cols-2">
        <section className="terminal-panel space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <h2 className="text-sm font-semibold text-foreground">Oturum ve güvenlik mimarisi</h2>
            <span className="signal-badge signal-neutral">
              {session ? "ETKİN OTURUM" : "OTURUM YOK"}
            </span>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {session
              ? `Etkin hesap: ${session.user.username} (${session.user.is_admin ? "Yönetici" : "Standart kullanıcı"}). Oturum bitişi: ${new Date(session.expiresAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} (İstanbul).`
              : "Şu anda etkin yönetici oturumu bulunmuyor."}
          </p>
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">HTTP Oturum Taşıyıcısı</dt>
              <dd className="mt-0.5 font-medium text-foreground">HttpOnly; SameSite=Lax; Secure</dd>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Mutasyon Koruması</dt>
              <dd className="mt-0.5 font-medium text-foreground">Çift gönderimli X-CSRF-Token</dd>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">WebSocket Yetkilendirme</dt>
              <dd className="mt-0.5 font-medium text-foreground">30 saniyelik tek kullanımlık bilet</dd>
            </div>
            <div className="rounded-sm border border-border bg-base p-2.5">
              <dt className="text-muted-foreground">Tarayıcı Sırları</dt>
              <dd className="mt-0.5 font-medium text-foreground">localStorage üzerinde parola/token tutulmaz</dd>
            </div>
          </dl>
          {!session ? (
            <Link
              href="/login?next=%2Fsettings"
              className="inline-flex min-h-10 items-center text-xs font-medium text-primary underline underline-offset-4"
            >
              Yönetici girişi yap
            </Link>
          ) : null}
        </section>

        <section className="terminal-panel space-y-3 p-4">
          <div className="border-b border-border pb-2.5">
            <h2 className="text-sm font-semibold text-foreground">Veri bağlantıları, sunucu alarmları ve site AI</h2>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Kripto fiyat ve mumları Binance Spot akışından gelir; Ana Sayfa ve Grafik ekranlarında BIST için isteğe bağlı gecikmeli günlük veri anahtarı sunulur. Kayıtlı çalışmalar Araştırma Merkezi üzerinden salt okunur incelenir; site AI analizi /ai ekranından başlatılır.
          </p>
          <p className="text-xs leading-5 text-muted-foreground">
            Kendi sembol, gösterge ve eşik kurallarınızı alarm merkezinde yönetebilirsiniz. Sunucu alarm servisi çalışırken bu kurallar tarayıcı kapalı olsa da değerlendirilir. Telegram bildirimi varsayılan olarak kapalıdır; bildirim hedefi sunucu yapılandırmasından gelir ve bağlantı sırları burada görüntülenmez.
          </p>
          <p className="text-xs leading-5 text-muted-foreground">
            Önceki sürümde bu sayfaya girilen strateji değerleri yalnız tarayıcıda tutuluyordu; sunucu hesaplamalarını değiştirmiyordu. Bu eski seçimler, gizli bağlantı alanları temizlenerek etkisiz geçmiş kayıtları olarak korunur.
          </p>
          {cleanup?.status === "blocked" ? (
            <p role="alert" className="rounded-sm border border-loss/40 bg-loss/10 p-2.5 text-xs leading-5 text-loss">
              Eski bağlantı bilgileri için tarayıcı temizliği tamamlanamadı. Tarayıcı depolama izinlerini kontrol edip sayfayı yenileyin.
            </p>
          ) : null}
          <div className="grid gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-3">
            {MODULE_SHORTCUTS.map((mod) => (
              <Link
                key={mod.href}
                href={mod.href}
                className="rounded-sm border border-border bg-base p-2.5 transition-colors hover:border-primary/40 hover:bg-raised"
              >
                <div className="text-xs font-semibold text-foreground">{mod.title}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{mod.subtitle}</div>
              </Link>
            ))}
          </div>
        </section>
      </section>

      <section className="terminal-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Bu tarayıcıdaki tercihler</h2>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              Yerel izleme listeleri, çizimler, sütunlar ve filtreler ilgili ekrandan düzenlenir ve bu tarayıcıda saklanır. Sunucu izleme listeleri ve alarmlar ise hesabınıza bağlıdır; yerel tercihler bunları değiştirmez.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 text-xs"
            onClick={exportLocalPreferences}
          >
            Tercihleri dışa aktar (JSON)
          </Button>
        </div>

        {notice ? (
          <p role="status" className="rounded-sm border border-border bg-base p-2.5 text-xs text-foreground">
            {notice}
          </p>
        ) : null}

        <ul className="divide-y divide-border rounded-sm border border-border bg-base">
          {items.map((item) => (
            <li
              key={item.key}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs transition-colors hover:bg-raised/40"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-foreground">{item.label}</p>
                  <span className="mono-numbers rounded-sm border border-border bg-surface px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {item.scope}
                  </span>
                </div>
                <p className="text-muted-foreground">{item.description}</p>
                <p className="mono-numbers text-[11px] text-muted-foreground">
                  {item.present
                    ? `Mevcut (${item.bytes.toLocaleString("tr-TR")} karakter) · ${item.key}`
                    : `Veri yok · ${item.key}`}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 text-xs"
                disabled={!item.present}
                onClick={() => setResetTarget(item)}
              >
                Sıfırla
              </Button>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <Link
            href="/scanner"
            className="inline-flex min-h-10 items-center text-xs font-medium text-primary underline underline-offset-4"
          >
            Hisse ve kripto takipçisini aç
          </Link>
          <Link
            href="/alarms"
            className="inline-flex min-h-10 items-center text-xs font-medium text-primary underline underline-offset-4"
          >
            Sunucu alarm merkezini aç
          </Link>
        </div>
      </section>

      <ActionDialog
        open={Boolean(resetTarget)}
        title="Yerel tercihi sıfırla"
        description={
          resetTarget
            ? `"${resetTarget.label}" bu tarayıcıdan silinecek. Sunucu alarmları ve sunucu listeleri etkilenmez.`
            : undefined
        }
        confirmLabel="Sıfırla"
        cancelLabel="Vazgeç"
        variant="danger"
        onCancel={() => setResetTarget(null)}
        onConfirm={confirmReset}
      />
    </PageShell>
  )
}
