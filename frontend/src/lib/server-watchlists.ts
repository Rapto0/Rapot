import type { AlarmSymbol } from "./api/advanced-alarms-api"

export const WATCHLIST_PAGE_SIZE = 50

/** A named server list is a live membership reference, never a copied alarm scope. */
export function serverWatchlistHref(id: string, view: "alarm" | "detail" | "chart" = "alarm") {
    const query = `serverList=${encodeURIComponent(id)}`
    return view === "chart" ? `/chart?${query}` : `/alarms?${query}${view === "alarm" ? "&action=new" : ""}`
}

export function serverWatchlistPage(symbols: readonly AlarmSymbol[], requestedPage: number) {
    const pages = Math.max(1, Math.ceil(symbols.length / WATCHLIST_PAGE_SIZE))
    const page = Math.min(pages - 1, Math.max(0, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 0))
    const rows = symbols.slice(page * WATCHLIST_PAGE_SIZE, (page + 1) * WATCHLIST_PAGE_SIZE)
    return {
        page, pages, rows,
        bist: rows.filter(row => row.market_type === "BIST").map(row => `${row.symbol}.IS`),
        crypto: rows.filter(row => row.market_type === "Kripto").map(row => row.symbol),
    }
}

export const builtinLists = { "@bist": "BIST Tüm", "@crypto": "Kripto USDT" } as const
export type BuiltinId = keyof typeof builtinLists
export const isBuiltin = (id: string): id is BuiltinId => Object.hasOwn(builtinLists, id)

export const memberId = (row: AlarmSymbol) => row.market_type + ":" + row.symbol

export function memberSearch(rows: readonly AlarmSymbol[], query: string) {
    const key = query.trim().toUpperCase()
    return key ? rows.filter(row => row.symbol.includes(key)) : rows
}

export function absoluteChange(price?: number, percent?: number | null) {
    if (price == null || percent == null || !Number.isFinite(price) || !Number.isFinite(percent) || percent <= -100) return null
    return (price * percent) / (100 + percent)
}

export function listFile(raw: string): { name: string; symbols: AlarmSymbol[] } {
    const data = JSON.parse(raw)
    if (data?.version !== 1 || typeof data.name !== "string" || !data.name.trim() || data.name.length > 80
        || !Array.isArray(data.symbols) || !data.symbols.length || data.symbols.length > 2000)
        throw new Error("Rapot liste dosyası geçersiz.")
    const keys = new Set<string>()
    const symbols = data.symbols.map((row: AlarmSymbol) => {
        if (!row || typeof row.symbol !== "string" || !(row.market_type === "BIST" ? /^[A-Z0-9]{1,20}$/ : /^[A-Z0-9]{1,20}USDT$/).test(row.symbol)
            || !["BIST", "Kripto"].includes(row.market_type) || keys.has(memberId(row)))
            throw new Error("Dosyada tekrarlı veya geçersiz sembol var.")
        keys.add(memberId(row))
        return { symbol: row.symbol, market_type: row.market_type }
    })
    return { name: data.name.trim(), symbols }
}
