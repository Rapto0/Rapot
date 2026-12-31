import type { ApiOpenTradeExposure, TradeCurrency } from "@/lib/api/types"
import type { TickerSnapshot } from "@/lib/binance-ticker-feed"
import type { Trade } from "@/lib/hooks/use-trades"

const MAX_QUOTE_AGE_MS = 60_000

export function readTradeQuote(feed: TickerSnapshot, symbol: string, now: number) {
    const price = feed.prices[symbol]?.price
    if (price === undefined || !Number.isFinite(price) || price <= 0) return null
    const receivedAt = feed.receivedAtBySymbol[symbol]
    const sourceAt = feed.sourceTimeBySymbol[symbol]
    if (!Number.isFinite(receivedAt)) return null
    const clock = Math.max(now, receivedAt)
    const live = feed.status === "connected" && feed.liveBySymbol[symbol] === true
        && clock - receivedAt < MAX_QUOTE_AGE_MS && Number.isFinite(sourceAt)
        && clock - sourceAt >= -5_000 && clock - sourceAt < MAX_QUOTE_AGE_MS
    return { price, live, sourceAt: Number.isFinite(sourceAt) ? sourceAt : null, receivedAt }
}

export function valueOpenTrade(trade: Trade, quote: ReturnType<typeof readTradeQuote>) {
    const { entryPrice, quantity, direction, status } = trade
    if (status !== "OPEN" || !quote?.live || !entryPrice || !quantity || !direction) return null
    const notional = entryPrice * quantity
    const difference = direction === "BUY" ? quote.price - entryPrice : entryPrice - quote.price
    const amount = difference * quantity
    const percent = (difference / entryPrice) * 100
    if (!Number.isFinite(notional) || notional <= 0 || !Number.isFinite(amount) || !Number.isFinite(percent)) return null
    return { amount, percent }
}

export type CurrencyValuation = {
    positions: number; valued: number; amount: number | null
    firstQuoteAt?: number; lastQuoteAt?: number
}

export function valueOpenExposure(exposure: readonly ApiOpenTradeExposure[], feed: TickerSnapshot, now: number) {
    const totals: Record<TradeCurrency, CurrencyValuation> = {
        TRY: { positions: 0, valued: 0, amount: 0 },
        USDT: { positions: 0, valued: 0, amount: 0 },
    }
    let unsupported = 0
    for (const group of exposure) {
        if (group.currency !== "TRY" && group.currency !== "USDT") {
            unsupported += group.positions
            continue
        }
        const total = totals[group.currency]
        total.positions += group.positions
        const quote = group.symbol && group.priceable > 0 ? readTradeQuote(feed, group.symbol, now) : null
        if (!quote?.live || quote.sourceAt === null || group.net_quantity === null || group.net_cost === null) continue
        const amount = quote.price * group.net_quantity - group.net_cost
        if (!Number.isFinite(amount)) continue
        total.valued += group.priceable
        total.firstQuoteAt = Math.min(total.firstQuoteAt ?? quote.sourceAt, quote.sourceAt)
        total.lastQuoteAt = Math.max(total.lastQuoteAt ?? quote.sourceAt, quote.sourceAt)
        const next = total.amount === null ? NaN : total.amount + amount
        total.amount = Number.isFinite(next) ? next : null
    }
    for (const total of Object.values(totals)) {
        if (total.positions > 0 && total.valued === 0) total.amount = null
    }
    return { totals, unsupported }
}
