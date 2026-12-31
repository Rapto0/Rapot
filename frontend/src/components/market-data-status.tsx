"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import type { MarketSourceMetadata } from "@/lib/api/types"
import { marketDataLabel } from "@/lib/market-data-label"

export function MarketDataStatus({ metadata, compact = false }: { metadata?: MarketSourceMetadata; compact?: boolean }) {
    const pathname = usePathname()
    const { allowed } = usePrivateMarket()
    const isBinance = Boolean(metadata?.source?.toLowerCase().includes("binance"))
    const isLegacy = Boolean(metadata?.source && !isBinance)
    const message = !allowed
        ? "Piyasa verileri için yönetici hesabınızla giriş yapın."
        : metadata?.message || (isBinance
            ? "Binance · USDT piyasası"
            : "Kripto fiyat ve mumları Binance üzerinden alınır. BIST canlı veri kaynağı yapılandırılmadı.")
    const dotClass = !allowed
        ? "bg-amber-400"
        : isBinance
            ? "bg-cyan-400"
            : isLegacy
                ? "bg-amber-400"
                : "bg-brand"

    return (
        <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface text-xs text-muted-foreground ${compact ? "px-3 py-2" : "px-3.5 py-2.5"}`}
            role="status"
        >
            <div className="min-w-0 space-y-1">
                <p className="flex items-center gap-2">
                    <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                    <span>{message}</span>
                </p>
                {allowed && compact && metadata?.source && (
                    <p className="mono-numbers break-words pl-3.5 text-[11px]">{marketDataLabel(metadata)}</p>
                )}
                {!compact && metadata?.provider_time && (
                    <p className="mono-numbers pl-3.5 text-[11px]">Sağlayıcı zamanı: {metadata.provider_time}</p>
                )}
                {!compact && metadata?.received_at && (
                    <p className="mono-numbers pl-3.5 text-[11px]">
                        Son alım: {new Date(metadata.received_at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}
                    </p>
                )}
            </div>
            {!allowed && (
                <Link
                    className="inline-flex min-h-9 shrink-0 items-center rounded-sm border border-brand/50 bg-brand/15 px-3 text-xs font-semibold text-foreground transition-colors hover:bg-brand/25"
                    href={"/login?next=" + encodeURIComponent(pathname || "/")}
                >
                    Giriş yap
                </Link>
            )}
        </div>
    )
}
