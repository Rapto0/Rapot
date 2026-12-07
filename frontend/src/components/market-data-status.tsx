"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import type { MarketSourceMetadata } from "@/lib/api/types"

export function MarketDataStatus({ metadata, compact = false }: { metadata?: MarketSourceMetadata; compact?: boolean }) {
    const pathname = usePathname()
    const { allowed } = usePrivateMarket()
    const message = !allowed ? "Piyasa verileri için yönetici hesabınızla giriş yapın."
        : metadata?.message || (metadata?.source?.toLowerCase().includes("binance")
            ? "Binance · USDT piyasası"
            : "Kripto fiyat ve mumları Binance üzerinden alınır. BIST canlı veri kaynağı yapılandırılmadı.")
    return <div className={`flex flex-wrap items-center justify-between gap-2 border border-border bg-surface text-xs text-muted-foreground ${compact ? "px-3 py-2" : "p-3"}`} role="status">
        <div className="min-w-0 space-y-1"><p>{message}</p>{!compact && metadata?.provider_time && <p>Sağlayıcı zamanı: {metadata.provider_time}</p>}{!compact && metadata?.received_at && <p>Son alım: {new Date(metadata.received_at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>}</div>
        {!allowed && <Link className="inline-flex min-h-11 shrink-0 items-center text-primary underline" href={"/login?next=" + encodeURIComponent(pathname || "/")}>Giriş yap</Link>}
    </div>
}
