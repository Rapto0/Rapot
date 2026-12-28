import { drawingStorageKey, parseDrawings, serializeDrawings } from "./chart-drawings"
import { chartLinkTimeframe } from "./chart-route"

export const DRAWING_PREFIX = "rapot.chart.drawings.v1:"
export const MAX_FILE_BYTES = 24 * 1024 * 1024
type Store = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">
export type Entry = { key: string; group: string; count: number; size: number; raw: string; legacy: boolean }

function identify(key: string, owner: string) {
  if (!owner || !key.startsWith(DRAWING_PREFIX)) return
  const parts = key.slice(DRAWING_PREFIX.length).split(":")
  if (parts.length !== 3 && parts.length !== 4) return
  const [market, encodedSymbol, timeframe, user] = parts
  if ((market !== "BIST" && market !== "Kripto") || !timeframe || chartLinkTimeframe(timeframe, market) !== timeframe) return
  if (user !== undefined && user !== encodeURIComponent(owner)) return
  let symbol: string
  try { symbol = decodeURIComponent(encodedSymbol) } catch { return }
  if (!/^[A-Z0-9\p{Script=Han}]{1,32}$/u.test(symbol)) return
  const scoped = drawingStorageKey(market, symbol, timeframe, owner)
  if (key !== scoped && key !== drawingStorageKey(market, symbol, timeframe)) return
  return { group: market + " · " + symbol, legacy: user === undefined, scoped }
}

export function drawingInventory(store: Store, owner: string) {
  const entries: Entry[] = []
  let skipped = 0
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (!key) continue
    const id = identify(key, owner)
    if (!id) continue
    const raw = store.getItem(key)
    const parsed = parseDrawings(raw)
    if (parsed.error || !raw) { skipped++; continue }
    entries.push({ key, group: id.group, count: parsed.drawings.length, size: raw.length, legacy: id.legacy,
      raw: serializeDrawings(parsed.drawings) })
  }
  return { entries, skipped }
}

export function drawingBackup(entries: Entry[], owner: string) {
  return { version: 1, owner, records: entries.map(entry => ({ key: entry.key, data: JSON.parse(entry.raw) })) }
}

export function restorePlan(input: unknown, owner: string) {
  const backup = (input as { drawingBackup?: unknown })?.drawingBackup ?? input
  const { version, owner: account, records } = (backup ?? {}) as ReturnType<typeof drawingBackup>
  if (!owner || account !== owner || version !== 1 || !Array.isArray(records) || !records.length) throw Error("Hesap veya dosya geçersiz.")
  const plan: Entry[] = []
  const seen = new Set<string>()
  for (const record of records) {
    const id = typeof record?.key === "string" ? identify(record.key, owner) : undefined
    const raw = JSON.stringify(record?.data)
    const parsed = parseDrawings(raw)
    if (!id || !raw || parsed.error || seen.has(record.key)) throw Error("Geçersiz çizim kaydı.")
    seen.add(record.key)
    plan.push({ key: record.key, group: id.group, legacy: id.legacy, raw: serializeDrawings(parsed.drawings), count: parsed.drawings.length, size: raw.length })
  }
  return plan
}

export function legacyCopies(store: Store, entries: Entry[], owner: string) {
  return entries.flatMap(entry => {
    const id = identify(entry.key, owner)
    if (!id?.legacy || store.getItem(id.scoped) !== null) return []
    return [{ ...entry, key: id.scoped, legacy: false }]
  })
}

export function applyDrawingPlan(store: Store, entries: Entry[], owner: string, reset = false) {
  const previous = new Map<string, string | null>()
  try {
    for (const entry of entries) {
      if (!identify(entry.key, owner)) throw Error("Geçersiz hesap.")
      const old = store.getItem(entry.key)
      if (reset && (old == null || serializeDrawings(parseDrawings(old).drawings) !== entry.raw)) throw Error("Çizim değişti.")
      if (reset) store.removeItem(entry.key)
      else store.setItem(entry.key, entry.raw)
      previous.set(entry.key, old)
    }
  } catch (error) {
    for (const [key, value] of [...previous].reverse()) {
      if (value === null) store.removeItem(key)
      else store.setItem(key, value)
    }
    throw error
  }
}
