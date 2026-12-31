import type { MarketSourceMetadata } from "@/lib/api/types"

const clock = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
})

export function marketTime(value?: string | number | null) {
    // A date-only archive entry identifies a session, never a precise trade.
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
    if (typeof value === "string" && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null
    const stamp = typeof value === "string" ? Date.parse(value) : value
    return stamp && Number.isFinite(stamp) && Math.abs(stamp) <= 8.64e15 ? clock.format(stamp) + " TSİ" : null
}

export function marketDataLabel(data: MarketSourceMetadata, candle = true) {
    const provider = marketTime(data.provider_time)
    const received = marketTime(data.received_at)
    const end = marketTime(data.candle_end)
    return [
        data.source || "Kaynak bilinmiyor",
        provider && "Veri zamanı " + provider,
        received && "Alım " + received,
        candle && (data.forming === true ? "Oluşan mum" : data.forming === false ? "Kapanmış mum" : "Kapanış teyitsiz"),
        end && "Mum sonu " + end,
        data.incomplete_count && data.incomplete_count > 0 && data.incomplete_count + " eksik mum",
        data.warmup_reason && "Hazırlık " + data.warmup_reason,
        data.data_version ? "Sürüm " + data.data_version : "Sürüm bilinmiyor",
    ].filter(Boolean).join(" · ")
}
