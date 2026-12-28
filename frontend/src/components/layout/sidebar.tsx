"use client"

import { useEffect, useState } from "react"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { readTerminalPreferences } from "@/lib/terminal-preferences"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { isActiveRoute, NAV_GROUP_LABELS, navigation, type NavGroup } from "./navigation"

const GROUP_ORDER: readonly NavGroup[] = ["market", "operations", "system"]

export function Sidebar() {
  const pathname = usePathname()

  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const refresh = () => {
      try {
        setCompact(localStorage.getItem("rapot.sidebar.compact") === "true")
        document.documentElement.dataset.density = readTerminalPreferences().density
      } catch { /* Storage may be unavailable. */ }
    }
    refresh()
    window.addEventListener("storage", refresh)
    return () => window.removeEventListener("storage", refresh)
  }, [])

  if (pathname === "/login") return null
  return (
    <aside data-compact={compact} className="terminal-nav fixed left-0 top-0 z-[60] hidden h-dvh w-14 flex-col border-r border-sidebar-border bg-sidebar md:flex xl:w-48">
      <div className="flex h-10 shrink-0 items-center justify-center border-b border-sidebar-border xl:justify-between xl:px-3">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-[-0.02em]" aria-label="Rapot ana sayfa">
          <span className="flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--brand-border)] bg-[var(--brand-soft)] text-xs font-bold text-[#93c5fd]">
            R
          </span>
          <span className="hidden text-sm text-foreground xl:inline">Rapot</span>
        </Link>
        <span className="mono-numbers hidden rounded-sm border border-border bg-surface px-1.5 py-0.5 text-[9px] uppercase tracking-[0.08em] text-muted-foreground xl:inline">
          PRO
        </span>
      </div>

      <nav aria-label="Ana gezinme" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 py-3 xl:px-2">
        {GROUP_ORDER.map((group) => {
          const items = navigation.filter((item) => item.group === group)
          return (
            <div key={group} className="space-y-1">
              <div className="hidden px-2.5 pb-1 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/70 xl:block">
                {NAV_GROUP_LABELS[group]}
              </div>
              {items.map((item) => {
                const active = isActiveRoute(pathname, item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={`${item.name} · ${NAV_GROUP_LABELS[group]}`}
                    aria-label={item.name}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-[42px] items-center justify-center gap-3 rounded-sm border border-transparent text-muted-foreground transition-colors hover:bg-raised hover:text-foreground xl:justify-start xl:px-3",
                      active && "border-border bg-raised font-medium text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[2px] before:bg-[#3b82f6]"
                    )}
                  >
                    <item.icon className={cn("h-4 w-4 shrink-0", active && "text-[#93c5fd]")} aria-hidden="true" />
                    <span className="hidden truncate text-xs xl:inline">{item.name}</span>
                  </Link>
                )
              })}
            </div>
          )
        })}
      </nav>

      <button type="button" aria-expanded={!compact} aria-label={compact ? "Menüyü genişlet ve sabitle" : "Menüyü daralt"}
        title={compact ? "Menüyü genişlet ve sabitle" : "Menüyü daralt"}
        className="hidden h-10 shrink-0 items-center justify-center gap-2 border-t border-border text-xs text-muted-foreground hover:bg-raised xl:flex"
        onClick={() => {
          setCompact(!compact)
          try { localStorage.setItem("rapot.sidebar.compact", String(!compact)) } catch { /* Session only */ }
        }}>
        {compact ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" /> Menüyü daralt</>}
      </button>
      <div className="hidden shrink-0 border-t border-sidebar-border px-3 py-2.5 text-[10px] text-muted-foreground xl:block">
        <div className="flex items-center justify-between">
          <span className="uppercase tracking-[0.06em]">Veri Akışı</span>
          <span className="mono-numbers text-cyan-300">Binance 7/24</span>
        </div>
      </div>
    </aside>
  )
}
