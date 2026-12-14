"use client"

import Link from "next/link"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { MarketScreener } from "@/components/scanner/market-screener"
import { RsiTracker } from "@/components/scanner/rsi-tracker"
import { parseTrackerUrlState, type TrackerMarket } from "@/lib/rsi-tracker"

export function ScannerWorkspace() {
  const [mode, setMode] = useState<"tracker" | "screener">("tracker")
  const [scanMarket, setScanMarket] = useState<TrackerMarket>("BIST")
  return <div className="min-w-0 space-y-6">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Takipçi görünümü">
      <Button type="button" variant={mode === "tracker" ? "default" : "outline"} className="min-h-11" aria-pressed={mode === "tracker"} onClick={() => setMode("tracker")}>RSI takipçisi</Button>
      <Button type="button" variant={mode === "screener" ? "default" : "outline"} className="min-h-11" aria-pressed={mode === "screener"} onClick={() => {
        if (mode === "screener") return
        setScanMarket(parseTrackerUrlState(window.location.search).market ?? "BIST")
        setMode("screener")
      }}>Tam evren taraması</Button>
    </div>
    {mode === "tracker" ? <RsiTracker /> : <MarketScreener initialMarket={scanMarket} />}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs">
      <p className="text-muted-foreground">Takipçi seçimi alarmlarınızı değiştirmez.</p>
      <Link href="/chart" className="inline-flex min-h-11 items-center underline underline-offset-4">Gelişmiş Grafik</Link>
      <Link href="/alarms?manage=watchlists#watchlists" className="inline-flex min-h-11 items-center underline underline-offset-4">İzleme listelerini ve alarmları yönet</Link>
    </div>
  </div>
}
