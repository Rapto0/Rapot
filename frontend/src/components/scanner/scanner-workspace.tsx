"use client"

import Link from "next/link"
import { RsiTracker } from "@/components/scanner/rsi-tracker"

export function ScannerWorkspace() {
  return <div className="min-w-0 space-y-6">
    <RsiTracker />
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs">
      <p className="text-muted-foreground">Takipçi seçimi alarmlarınızı değiştirmez.</p>
      <Link href="/alarms?manage=watchlists#watchlists" className="inline-flex min-h-11 items-center underline underline-offset-4">İzleme listelerini ve alarmları yönet</Link>
    </div>
  </div>
}
