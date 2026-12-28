"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { QuickSearch, AlarmCount } from "./quick-search"
import { Bell, Clock3 } from "lucide-react"
import { cn } from "@/lib/utils"
import { useApiHealth } from "@/lib/hooks/use-health"
import { SessionControls } from "@/components/auth/session-controls"
import { bistSessionLabel } from "@/lib/bist-session"
import { pageName } from "./navigation"

export function Header() {
  const pathname = usePathname()
  const { apiState } = useApiHealth()
  const activePage = pageName(pathname)
  if (pathname === "/login") return null
  return (
    <header className="terminal-header fixed left-0 right-0 top-0 z-50 hidden h-10 border-b border-border bg-surface/95 backdrop-blur-sm md:left-14 md:block xl:left-48">
      <div className="flex h-full items-center justify-between gap-2 px-2 lg:px-4">
        <div className="hidden min-w-0 items-center gap-2.5 lg:flex text-xs">
          <Link href="/" className="font-semibold tracking-[-0.01em] text-foreground transition-colors hover:text-brand">
            Rapot
          </Link>
          <span className="text-border-strong">/</span>
          <span className="truncate font-medium text-foreground">{activePage}</span>
        </div>

        <HeaderClock />
        <QuickSearch />
        <div className="flex shrink-0 items-center gap-2">
          <SessionControls />

          <div className="flex items-center gap-1.5 rounded-sm border border-border bg-base/70 px-2 py-1 text-xs text-muted-foreground">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                apiState === "connected" ? "bg-profit" : apiState === "error" || apiState === "degraded" ? "bg-loss" : "bg-neutral"
              )}
            />
            <span className="label-uppercase text-[10px] tracking-[0.06em]">
              {apiState === "connected"
                ? "API Bağlı"
                : apiState === "degraded" ? "API Kısmi arıza" : apiState === "error"
                  ? "API Kopuk"
                  : apiState === "loading"
                    ? "API Yükleniyor"
                    : "API Bilinmiyor"}
            </span>
          </div>

          <Link
            href="/alarms"
            className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-border bg-raised/60 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:bg-raised hover:text-foreground"
            aria-label="Alarmlar ve bildirim geçmişi"
          >
            <Bell className="h-3.5 w-3.5 text-brand" />
            <span className="hidden xl:inline">Alarmlar</span><AlarmCount onAlarms={pathname === "/alarms"} />
          </Link>
        </div>
      </div>
    </header>
  )
}

function HeaderClock() {
  const [currentTime, setCurrentTime] = useState<Date | null>(null)
  const sessionText = currentTime ? bistSessionLabel(currentTime.getTime()) : "BIST seans takvimi"
  const sessionOpen = currentTime ? sessionText.startsWith("Planlı seans") : false

  useEffect(() => {
    const updateClock = () => setCurrentTime(new Date())
    updateClock()
    const timer = setInterval(updateClock, 1000)
    return () => clearInterval(timer)
  }, [])

  return <>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border bg-base/80 px-2 py-0.5 text-[10px] text-muted-foreground">
            <Clock3
              aria-hidden="true"
              className={cn("h-3 w-3 shrink-0", sessionOpen ? "text-profit" : "text-muted-foreground")}
            />
            <span>{sessionText}</span>
          </span>

    <div className="hidden shrink-0 2xl:order-last xl:block">
          <div className="mono-numbers text-xs text-muted-foreground">
            {currentTime?.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul",
              day: "2-digit",
              month: "short",
              year: "numeric",
            }) ?? "--"}
            <span className="mx-2 text-ghost">|</span>
            {currentTime?.toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }) ?? "--"}
          </div>


    </div>
  </>
}
