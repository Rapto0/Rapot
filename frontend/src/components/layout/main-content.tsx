"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { useSessionChecked } from "@/lib/hooks/use-session"

const SESSION_PAGES = new Set(["alarms", "ai", "calendar", "health", "login", "research", "scanner", "settings", "trades"])

export function MainContent({ children }: { children: ReactNode }) {
  const page = usePathname()?.split("/")[1] ?? ""
  const sessionChecked = useSessionChecked()
  return (
    <main id="main-content" tabIndex={-1} className="min-h-dvh min-w-0 pb-[calc(80px+env(safe-area-inset-bottom))] pt-[56px] md:pb-4 md:pl-14 md:pt-10 xl:pl-48">
      {!sessionChecked && SESSION_PAGES.has(page) ? (
        <div role="status" className="m-4 flex items-center gap-2.5 border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-[#3b82f6] animate-pulse-dot" aria-hidden="true" />
          Oturum kontrol ediliyor…
        </div>
      ) : children}
    </main>
  )
}
