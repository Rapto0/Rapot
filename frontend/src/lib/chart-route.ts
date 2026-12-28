export interface ChartSearchParams {
  symbol?: string | string[]
  market?: string | string[]
  timeframe?: string | string[]
  tf?: string | string[]
}

const firstValue = (value: string | string[] | undefined): string | undefined => {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === "string" ? first.trim() : undefined
}

export const BIST_ALLOWED_TIMEFRAMES = new Set([
  "15m", "30m", "1h", "2h", "4h", "1d", "2d", "3d", "4d", "5d", "6d",
  "1wk", "2wk", "3wk", "1mo", "2mo", "3mo",
])
const CRYPTO_TIMEFRAMES = new Set([...BIST_ALLOWED_TIMEFRAMES, "1m", "5m", "8h", "12h"])

export function chartLinkTimeframe(value: string | null | undefined, market: "BIST" | "Kripto") {
  if (!value) return undefined
  const allowed = market === "BIST" ? BIST_ALLOWED_TIMEFRAMES : CRYPTO_TIMEFRAMES
  if (allowed.has(value)) return value
  const match = /^(\d{1,4})([DWM]?)$/.exec(value)
  if (!match) return undefined
  const count = Number(match[1])
  const unit = match[2]
  const converted = unit ? `${count}${unit === "D" ? "d" : unit === "W" ? "wk" : "mo"}`
    : count % 60 === 0 ? `${count / 60}h` : `${count}m`
  return allowed.has(converted) ? converted : undefined
}

export function resolveChartSelection(params: ChartSearchParams = {}): {
  symbol: string
  market: "BIST" | "Kripto"
  timeframe?: string
} {
  const market = firstValue(params.market)?.toLowerCase() === "kripto" ? "Kripto" : "BIST"
  const symbol = firstValue(params.symbol)?.toUpperCase() ?? ""
  const timeframe = chartLinkTimeframe(firstValue(params.tf), market) ?? chartLinkTimeframe(firstValue(params.timeframe), market)

  return {
    // This validates URL syntax, not whether a symbol is listed by the provider.
    symbol: /^[A-Z0-9]{1,32}$/.test(symbol) ? symbol : market === "Kripto" ? "BTCUSDT" : "THYAO",
    market,
    ...(timeframe ? { timeframe } : {}),
  }
}
