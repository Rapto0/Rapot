import { TERMINAL_KEY, terminalPreferences } from "./terminal-preferences"
import { ALARM_SOUND_KEY } from "@/lib/alarm-sound"
import { RSI_COLUMNS_STORAGE_KEY } from "@/lib/rsi-tracker"

export const MANAGED_BROWSER_KEYS = [
  { key: TERMINAL_KEY, label: "Terminal tercihleri", description: "Piyasa, grafik periyodu, tablo yoğunluğu ve alarm sesi." },
  { key: ALARM_SOUND_KEY, label: "Alarm sesi", description: "Yeni sunucu alarmı için bu tarayıcıdaki ses tercihi." },
  { key: RSI_COLUMNS_STORAGE_KEY, label: "RSI takipçisi sütunları", description: "Takipçi tablosunda seçili zaman dilimleri." },
  { key: "rapot.dashboard.indicators.v1", label: "Grafik göstergeleri", description: "Açık göstergeler, görünürlük ve parametreler." },
  { key: "rapot.dashboard.watchlists.v1", label: "Yerel izleme listeleri", description: "Bu tarayıcıya kaydedilen listeler ve notlar." },
  { key: "rapot.dashboard.watchlist-alarms.v1", label: "Yerel alarm kuralları", description: "Tarayıcıya kaydedilen eski kurallar." },
] as const

export type LocalPreferenceItem = (typeof MANAGED_BROWSER_KEYS)[number] & {
  status: "pending" | "missing" | "stored" | "blocked"
  length?: number
}

type PreferenceStorage = Pick<Storage, "getItem">

export function inspectBrowserPreferences(storage?: PreferenceStorage): LocalPreferenceItem[] {
  return MANAGED_BROWSER_KEYS.map(item => {
    try {
      const raw = (storage ?? window.localStorage).getItem(item.key)
      return raw === null ? { ...item, status: "missing" } : { ...item, status: "stored", length: raw.length }
    } catch {
      return { ...item, status: "blocked" }
    }
  })
}

function record(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input)
}

export async function exportBrowserPreferences(storage: PreferenceStorage) {
  const { ALL_RSI_COLUMNS } = await import("@/lib/rsi-tracker")
  const { AVAILABLE_INDICATORS } = await import("@/lib/indicators")
  const { normalizeStoredWatchlists, normalizeWatchlistAlarmRules } = await import("@/lib/watchlist-alarms")
  const preferences: Record<string, unknown> = {}
  let skipped = 0
  let unreadable = 0
  for (const { key } of MANAGED_BROWSER_KEYS) {
    let raw: string | null
    try {
      raw = storage.getItem(key)
    } catch {
      unreadable++
      continue
    }
    if (raw === null) continue
    try {
      const parsed: unknown = JSON.parse(raw)
      if (key === TERMINAL_KEY && record(parsed)) {
        preferences[key] = terminalPreferences(parsed)
      } else if (key === ALARM_SOUND_KEY && typeof parsed === "boolean") {
        preferences[key] = parsed
      } else if (key === RSI_COLUMNS_STORAGE_KEY && Array.isArray(parsed)) {
        const periods = ALL_RSI_COLUMNS.filter(period => parsed.includes(period))
        if (periods.length) preferences[key] = periods
        else skipped++
      } else if (key === "rapot.dashboard.indicators.v1" && Array.isArray(parsed)) {
        const indicators = parsed.flatMap(entry => {
          if (!record(entry)) return []
          const meta = AVAILABLE_INDICATORS.find(indicator => indicator.id === entry.id)
          if (!meta) return []
          const values = record(entry.params) ? entry.params : {}
          const params = Object.fromEntries(Object.entries(meta.defaultParams).map(([name, fallback]) => {
            const value = values[name]
            return [name, typeof value === "number" && Number.isFinite(value) ? value : fallback]
          }))
          return [{ id: meta.id, params, visible: entry.visible !== false }]
        })
        if (indicators.length || !parsed.length) preferences[key] = indicators
        else skipped++
      } else if (key === "rapot.dashboard.watchlists.v1" && Array.isArray(parsed)) {
        const lists = normalizeStoredWatchlists(parsed)
        if (lists.length || !parsed.length) preferences[key] = lists
        else skipped++
      } else if (key === "rapot.dashboard.watchlist-alarms.v1" && Array.isArray(parsed)) {
        const rules = normalizeWatchlistAlarmRules(parsed)
        if (rules.length || !parsed.length) preferences[key] = rules
        else skipped++
      } else {
        skipped++
      }
    } catch {
      skipped++
    }
  }
  return { preferences, skipped, unreadable }
}
