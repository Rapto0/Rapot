import { chartLinkTimeframe } from "./chart-route"

export const TERMINAL_KEY = "rapot.preferences.v1"
export const SOUND_KEY = "rapot.alarm-sound.v1"

export type TerminalPreferences = {
  market: "BIST" | "Kripto"
  timeframe: string
  density: "standard" | "compact"
  alarmSound: boolean
}

export const DEFAULTS: TerminalPreferences = {
  market: "BIST", timeframe: "1d", density: "standard", alarmSound: false,
}

export function terminalPreferences(input: unknown): TerminalPreferences {
  const value = (input && typeof input === "object" ? input : {}) as Partial<TerminalPreferences>
  const market = value.market === "Kripto" ? "Kripto" : "BIST"
  return {
    market,
    timeframe: typeof value.timeframe === "string" ? chartLinkTimeframe(value.timeframe, market) ?? "1d" : "1d",
    density: value.density === "compact" ? "compact" : "standard",
    alarmSound: value.alarmSound === true,
  }
}

export function readTerminalPreferences(): TerminalPreferences {
  try {
    const raw = window.localStorage.getItem(TERMINAL_KEY)
    const parsed = terminalPreferences(raw ? JSON.parse(raw) : null)
    return { ...parsed, alarmSound: parsed.alarmSound || window.localStorage.getItem(SOUND_KEY) === "true" }
  } catch { return { ...DEFAULTS } }
}

export function saveTerminalPreferences(input: TerminalPreferences) {
  const prefs = terminalPreferences(input)
  window.localStorage.setItem(TERMINAL_KEY, JSON.stringify(prefs))
  window.localStorage.removeItem(SOUND_KEY)
  document.documentElement.dataset.density = prefs.density
  return prefs
}
