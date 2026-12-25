"use client"

import { useState } from "react"

const ranges = [
    { value: "1h", label: "1 hafta" },
    { value: "1a", label: "1 ay" },
    { value: "3a", label: "3 ay" },
] as const

type Range = typeof ranges[number]["value"]

interface BistReferenceOptions {
    allowed: boolean
    symbol: string
    catalog?: readonly string[]
    scope: string
    hasCandles: boolean
    loading: boolean
}

// Only catalog symbols may leave Rapot. Never forward the chart URL, session or watchlist.
export function useBistReference({ allowed, symbol, catalog, scope, hasCandles, loading }: BistReferenceOptions) {
    const [choice, setChoice] = useState<{ scope: string; external: boolean } | null>(null)
    const available = allowed && /^[A-Z0-9]{1,20}$/.test(symbol) && !!catalog?.includes(symbol)
    const external = available && (choice?.scope === scope ? choice.external : !loading && !hasCandles)
    return {
        available,
        external,
        select: (external: boolean) => setChoice({ scope, external }),
    }
}

export function BistReferenceChart({ symbol, hasCandles }: { symbol: string; hasCandles: boolean }) {
    const [range, setRange] = useState<Range>("1a")
    const [revision, setRevision] = useState(0)
    const source = `https://www.endeks24.com/${symbol.toLowerCase()}-hisse`
    return <section aria-label={`${symbol} gecikmeli fiyat grafiği`} className="min-w-0 px-2 py-3 sm:px-4">
        <div className="mx-auto max-w-[720px] space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    <strong className="font-mono text-sm">{symbol} · TL</strong>
                    <span className="text-muted-foreground">Gecikmeli fiyat</span>
                </div>
                <div role="group" aria-label="Endeks24 tarih aralığı" className="flex flex-wrap gap-1 rounded border border-border p-1">
                    {ranges.map(item => <button type="button" key={item.value}
                        aria-pressed={item.value === range} onClick={() => setRange(item.value)}
                        className="min-h-9 rounded-sm px-3 hover:bg-muted focus-visible:outline-primary aria-pressed:bg-primary/15 aria-pressed:text-primary">
                        {item.label}
                    </button>)}
                </div>
            </div>
            <iframe key={`${symbol}-${range}-${revision}`} title={`${symbol} hisse grafiği, Endeks24`}
                src={`https://www.endeks24.com/grafik?kod=${symbol}&aralik=${range}&para=tl`}
                width="100%" height="380" className="block w-full rounded border border-border bg-white md:h-[480px]"
                loading="lazy" sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" />
            <div className="flex flex-wrap items-center justify-between gap-2">
                <a href={source} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                    className="inline-flex min-h-9 items-center font-medium text-primary underline underline-offset-4">
                    Kaynak · Endeks24’te {symbol} sayfasını aç ↗
                </a>
                <button type="button" onClick={() => setRevision(value => value + 1)}
                    className="min-h-9 rounded border border-border px-3 hover:bg-muted">
                    Grafiği yenile
                </button>
            </div>
            <p className="leading-5 text-muted-foreground">
                {!hasCandles && "Seçili periyot için Rapot mumları bulunamadı. "}
                Son işlem tarihini Endeks24 grafiğinden kontrol edin. Çizimler ve göstergeler Rapot mumlarıyla çalışır.
            </p>
        </div>
    </section>
}
