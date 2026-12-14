import type { AIAnalysisParams, ApiAIAnalysis } from "@/lib/api/types"

export type AnalysisContext = Required<AIAnalysisParams>
export type AnalysisSearchParams = Partial<Record<"symbol" | "market" | "strategy" | "timeframe", string | string[]>>

export const DEFAULT_ANALYSIS_CONTEXT: AnalysisContext = { symbol: "", market_type: "AUTO", strategy: "HUNTER", timeframe: "ALL" }

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim().toUpperCase()
const TIMEFRAME_ALIASES: Record<string, AnalysisContext["timeframe"]> = {
  ALL: "ALL", "1D": "1D", "1W": "1W", "W-FRI": "1W", "2W": "2W", "2W-FRI": "2W",
  "3W": "3W", "3W-FRI": "3W", "1M": "1M", ME: "1M",
}

export function analysisSymbol(value: string) {
  const symbol = value.trim().toUpperCase()
  return symbol.length <= 20 && /^[A-Z0-9]+(?:\.IS)?$/.test(symbol) ? symbol : ""
}

export function resolveAnalysisContext(params: AnalysisSearchParams = {}): AnalysisContext {
  const market = first(params.market)
  const timeframe = first(params.timeframe)
  return {
    symbol: analysisSymbol(first(params.symbol) ?? ""),
    market_type: market === "BIST" ? "BIST" : market === "KRIPTO" || market === "KRYPTO" ? "Kripto" : "AUTO",
    strategy: first(params.strategy) === "COMBO" ? "COMBO" : "HUNTER",
    timeframe: timeframe && Object.hasOwn(TIMEFRAME_ALIASES, timeframe) ? TIMEFRAME_ALIASES[timeframe] : "ALL",
  }
}

export function archivedAnalysisContext(row: ApiAIAnalysis): AnalysisContext | null {
  const match = /^MANUAL_(COMBO|HUNTER)_([A-Z0-9-]+)$/.exec(row.scenario_name?.trim().toUpperCase() ?? "")
  if (!match || !Object.hasOwn(TIMEFRAME_ALIASES, match[2])) return null
  const context = resolveAnalysisContext({ symbol: row.symbol, market: row.market_type, strategy: match[1], timeframe: match[2] })
  return context.symbol && context.market_type !== "AUTO" ? context : null
}

export function analysisHref(context: AnalysisContext) {
  const params = new URLSearchParams()
  if (context.symbol) params.set("symbol", context.symbol)
  if (context.market_type !== "AUTO") params.set("market", context.market_type)
  if (context.strategy !== "HUNTER") params.set("strategy", context.strategy)
  if (context.timeframe !== "ALL") params.set("timeframe", context.timeframe)
  return params.size ? `/ai?${params.toString()}` : "/ai"
}
