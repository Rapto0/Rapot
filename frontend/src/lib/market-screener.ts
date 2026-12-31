import { RSI_TIMEFRAMES, type TrackerMarket } from "./rsi-tracker"

export const SCREENER_LABELS = {
    price: "Fiyat", change_pct: "24 sa. değişim", volume_24h: "24 sa. hacim",
    rsi: "RSI (14)", ema20: "EMA (20)", ema_trend: "EMA20 trendi", combo_buy: "COMBO al", combo_sell: "COMBO sat",
    hunter_dip: "HUNTER dip", hunter_top: "HUNTER tepe",
} as const
export type ScreenerField = keyof typeof SCREENER_LABELS
export const QUOTE_FIELDS = ["price", "change_pct", "volume_24h"] as const
const ordinaryPeriods = ["1m", "5m", "15m", "30m", "1h", "4h", "1D", "1W", "1M"]

export interface ScreenerMetric { field: ScreenerField; period?: string }
export interface ScreenerCriterion { metric: ScreenerMetric; minimum?: number; maximum?: number }
export interface ScreenerRequest {
    market: TrackerMarket
    search: string
    filters: ScreenerCriterion[]
    sort: ScreenerMetric | null
    descending: boolean
    page: number
    limit?: number
    snapshot_id?: string
}
export interface ScreenerReading { value: number; as_of: number; kind: "live" | "closed"; source: string; warmup_bars?: number }
export interface ScreenerResult {
    snapshot_id?: string; snapshot_age?: number
    market: TrackerMarket; observed_at: number; universe: number; candidates: number; matched: number
    coverage: Record<string, number>; page: number; pages: number; limit: number
    rows: { symbol: string; values: Record<string, ScreenerReading> }[]
}

export function screenerPeriods(field: ScreenerField, market?: TrackerMarket): readonly string[] {
    if (field === "rsi") return RSI_TIMEFRAMES.map(item => item.id)
    return QUOTE_FIELDS.some(key => key === field) ? [] : market === "BIST" ? ["1D", "1W", "1M"] : ordinaryPeriods
}

export function screenerMetric(field: ScreenerField): ScreenerMetric {
    return screenerPeriods(field).length ? { field, period: "1D" } : { field }
}

export function screenerKey(metric: ScreenerMetric) {
    return metric.period ? `${metric.field}:${metric.period}` : metric.field
}

export function screenerColumns(request: ScreenerRequest) {
    const metrics: ScreenerMetric[] = [
        ...QUOTE_FIELDS.map(field => ({ field })), ...request.filters.map(item => item.metric),
        ...(request.sort ? [request.sort] : []),
    ]
    return [...new Map(metrics.map(metric => [screenerKey(metric), metric])).values()]
}
