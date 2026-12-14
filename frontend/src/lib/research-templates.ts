import { analysisHref, analysisSymbol, resolveAnalysisContext } from "@/lib/ai-analysis-context"
import { trackerChartHref, type TrackerMarket } from "@/lib/rsi-tracker"

export interface ResearchTemplate {
  name: string
  operation: string
  params: Record<string, unknown>
}

export interface SavedResearchTemplate extends ResearchTemplate {
  id: string
  updated_at: string
}

interface ResearchSymbol {
  symbol: string
  market: TrackerMarket
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function parseJson(source: string): unknown {
  try {
    return JSON.parse(source.replace(/^\uFEFF/, ""))
  } catch {
    throw new Error("Geçerli bir JSON girin.")
  }
}

function validateParams(value: unknown): Record<string, unknown> {
  if (!record(value)) throw new Error("Parametreler bir JSON nesnesi olmalı.")
  const values: unknown[] = [value]
  while (values.length) {
    const item = values.pop()
    if (typeof item === "number" && !Number.isFinite(item)) throw new Error("JSON sayıları sonlu olmalı.")
    if (item !== null && typeof item === "object") {
      for (const child of Object.values(item)) values.push(child)
    }
  }
  return value
}

export function researchTemplateFromInput(name: string, operation: string, source: string): ResearchTemplate {
  return validateTemplate({ name, operation, params: parseJson(source) })
}

function validateTemplate(value: unknown): ResearchTemplate {
  if (!record(value) || typeof value.name !== "string" || typeof value.operation !== "string") {
    throw new Error("Her şablonda ad ve işlem türü olmalı.")
  }
  const name = value.name.trim()
  const operation = value.operation.trim()
  if (!name || !operation || name.length > 80 || operation.length > 80 || /[\r\n\t]/.test(name + operation)) {
    throw new Error("Şablon adı ve işlem türü tek satırda 1–80 karakter olmalı.")
  }
  return { name, operation, params: validateParams(value.params) }
}

export function parseResearchImport(source: string): ResearchTemplate[] {
  const value = parseJson(source)
  let items = Array.isArray(value) ? value : [value]
  if (record(value) && ("version" in value || "templates" in value)) {
    if (value.version !== 1) throw new Error("Bu şablon dosyası sürümü desteklenmiyor.")
    if (!Array.isArray(value.templates)) throw new Error("Şablon dosyasında bir templates dizisi olmalı.")
    items = value.templates
  } else if (record(value) && Array.isArray(value.studies)) items = value.studies
  if (!items.length || items.length > 100) throw new Error("JSON dosyasında 1–100 şablon olmalı.")
  return items.map(validateTemplate)
}

export function exportResearchTemplates(templates: ResearchTemplate[]) {
  return JSON.stringify({
    version: 1,
    templates: templates.map(({ name, operation, params }) => ({ name, operation, params })),
  }, null, 2)
}

function explicitMarket(value: unknown): TrackerMarket | undefined {
  if (typeof value !== "string") return
  const market = value.trim().toUpperCase()
  if (market === "BIST") return "BIST"
  if (["KRIPTO", "KRİPTO", "CRYPTO", "BINANCE"].includes(market)) return "Kripto"
}

export function normalizeResearchSymbol(value: string): string {
  return analysisSymbol(value.trim().replace(/^(?:BIST|BINANCE):/i, "")).replace(/\.IS$/, "")
}

export function researchSymbols(params: Record<string, unknown>): ResearchSymbol[] {
  const defaultMarket = explicitMarket(params.market_type) ?? explicitMarket(params.market)
  const rawSymbols = typeof params.symbols === "string" ? params.symbols.split(/[\s,]+/) : params.symbols
  const items = [
    params.symbol ?? params.ticker,
    ...(Array.isArray(rawSymbols) ? rawSymbols : []),
    ...(Array.isArray(params.positions) ? params.positions : []),
  ]
  const candidates = new Map<string, ResearchSymbol>()
  for (const item of items) {
    const value = record(item) ? item.symbol ?? item.ticker : item
    if (typeof value !== "string") continue
    const symbol = normalizeResearchSymbol(value)
    if (!symbol) continue
    const inferredMarket = /.+(?:USDT|USDC|FDUSD|BTC|ETH|TRY)$/.test(symbol) ? "Kripto" : "BIST"
    const itemMarket = record(item) ? explicitMarket(item.market_type) ?? explicitMarket(item.market) : undefined
    const prefix = /^(BIST|BINANCE):/i.exec(value.trim())?.[1]
    const market = itemMarket ?? explicitMarket(prefix) ?? (/\.IS$/i.test(value.trim()) ? "BIST" : defaultMarket ?? inferredMarket)
    candidates.set(`${market}:${symbol}`, { symbol, market })
  }
  return [...candidates.values()]
}

export function researchSymbolLinks(value: string, market: TrackerMarket) {
  const symbol = normalizeResearchSymbol(value)
  if (!symbol) return null
  return {
    chart: trackerChartHref(symbol, market),
    ai: analysisHref(resolveAnalysisContext({ symbol, market })),
    tracker: `/scanner?${new URLSearchParams({ market, q: symbol })}`,
  }
}
