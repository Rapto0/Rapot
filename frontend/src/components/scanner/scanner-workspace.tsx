"use client"

import Link from "next/link"
import { RsiTracker } from "@/components/scanner/rsi-tracker"

export function ScannerWorkspace() {
  return (
    <div className="min-w-0 space-y-4">
      <RsiTracker />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-surface px-4 py-3 text-xs">
        <p className="text-muted-foreground">
          Takipçi seçimi, sayfa içi RSI koşulları ve sütun düzeni mevcut sunucu alarmlarınızı değiştirmez.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/chart"
            className="inline-flex min-h-9 items-center rounded-sm border border-border bg-base px-3 font-medium text-foreground transition-colors hover:border-border-strong hover:bg-raised"
          >
            Gelişmiş Grafik
          </Link>
          <Link
            href="/alarms?manage=watchlists#watchlists"
            className="inline-flex min-h-9 items-center rounded-sm border border-brand/45 bg-brand/12 px-3 font-medium text-foreground transition-colors hover:bg-brand/20"
          >
            İzleme listelerini ve alarmları yönet
          </Link>
        </div>
      </div>
    </div>
  )
}
