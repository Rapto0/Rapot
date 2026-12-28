import { useEffect } from "react"

const priceFormat = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 8 })
const changeFormat = new Intl.NumberFormat("tr-TR", { signDisplay: "exceptZero", maximumFractionDigits: 2 })

export function usePriceTitle(symbol?: string | null, price?: number | null, changePercent?: number | null) {
  useEffect(() => {
    if (!symbol || price == null || !Number.isFinite(price)) return
    const previous = document.title
    const change = changePercent != null && Number.isFinite(changePercent) ? ` (${changeFormat.format(changePercent)}%)` : ""
    const title = `${symbol} ${priceFormat.format(price)}${change} · Rapot`
    document.title = title
    return () => { if (document.title === title) document.title = previous }
  }, [symbol, price, changePercent])
}
