"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { useApiHealth } from "@/lib/hooks/use-health"
import { SessionControls } from "@/components/auth/session-controls"
import { isActiveRoute, NAV_GROUP_LABELS, navigation, pageName, type NavGroup } from "./navigation"

const primaryItems = navigation.slice(0, 4)
const moreItems = navigation.slice(4)
const MOBILE_GROUPS: NavGroup[] = ["market", "operations", "system"]

export function MobileNav() {
  const pathname = usePathname()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const moreActive = moreItems.some((item) => isActiveRoute(pathname, item.href))

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (isOpen && !dialog.open) dialog.showModal()
    if (!isOpen && dialog.open) dialog.close()
    if (!isOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const desktop = window.matchMedia("(min-width: 768px)")
    const closeOnDesktop = () => { if (desktop.matches) dialog.close() }
    desktop.addEventListener("change", closeOnDesktop)
    closeOnDesktop()
    return () => {
      document.body.style.overflow = previousOverflow
      desktop.removeEventListener("change", closeOnDesktop)
    }
  }, [isOpen])

  // Back/forward navigation must not leave a modal over the new page.
  useEffect(() => { dialogRef.current?.close() }, [pathname])

  if (pathname === "/login") return null
  return (
    <>
      <nav aria-label="Mobil gezinme" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden">
        <div className="grid min-h-[64px] grid-cols-5">
          {primaryItems.map((item) => {
            const active = isActiveRoute(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.name}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground transition-colors",
                  active && "bg-raised/90 font-medium text-foreground"
                )}
              >
                {active && <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[2px] bg-brand" />}
                <item.icon className={cn("h-[18px] w-[18px]", active && "text-brand")} aria-hidden="true" />
                <span>{item.shortName}</span>
              </Link>
            )
          })}
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="dialog"
            aria-controls="mobile-menu"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(true)}
            className={cn(
              "relative flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground transition-colors",
              (moreActive || isOpen) && "bg-raised/90 font-medium text-foreground"
            )}
          >
            {(moreActive || isOpen) && <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[2px] bg-brand" />}
            <Menu className={cn("h-[18px] w-[18px]", (moreActive || isOpen) && "text-brand")} aria-hidden="true" />
            <span>Diğer</span>
          </button>
        </div>
      </nav>
      <dialog
        ref={dialogRef}
        id="mobile-menu"
        aria-labelledby="mobile-menu-title"
        onClose={() => {
          setIsOpen(false)
          if (!window.matchMedia("(min-width: 768px)").matches) triggerRef.current?.focus()
        }}
        onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close() }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto border-t border-border-strong bg-overlay p-0 text-foreground backdrop:bg-black/70"
      >
        <div className="px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <div className="label-uppercase text-[10px]">Rapot Terminal</div>
              <h2 id="mobile-menu-title" className="text-base font-semibold text-foreground">Diğer sayfalar</h2>
            </div>
            <button
              type="button"
              aria-label="Menüyü kapat"
              onClick={() => dialogRef.current?.close()}
              className="flex h-[44px] w-[44px] items-center justify-center rounded-sm border border-border bg-surface hover:bg-raised"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Diğer sayfalar" className="space-y-4">
            {MOBILE_GROUPS.map((group) => {
              const items = moreItems.filter((item) => item.group === group)
              if (!items.length) return null
              return (
                <div key={group} className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    {NAV_GROUP_LABELS[group]}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {items.map((item) => {
                      const active = isActiveRoute(pathname, item.href)
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => dialogRef.current?.close()}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-[52px] items-center gap-3 rounded-sm border border-border bg-surface px-3 text-sm transition-colors hover:border-border-strong hover:bg-raised",
                            active && "border-brand/50 bg-raised font-semibold"
                          )}
                        >
                          <item.icon className={cn("h-4 w-4 shrink-0", active ? "text-brand" : "text-muted-foreground")} aria-hidden="true" />
                          <span>{item.name}</span>
                        </Link>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </nav>
        </div>
      </dialog>
    </>
  )
}

export function MobileHeader() {
  const pathname = usePathname()
  const { apiState } = useApiHealth()
  if (pathname === "/login") return null
  return (
    <header className="fixed inset-x-0 top-0 z-50 flex h-[56px] items-center justify-between gap-3 border-b border-border bg-surface/95 px-3 backdrop-blur-sm md:hidden">
      <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="Rapot ana sayfa">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-brand/40 bg-brand/15 text-xs font-bold text-foreground">
          R
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold">{pageName(pathname)}</span>
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 shrink-0 rounded-full",
                apiState === "connected" ? "bg-profit" : apiState === "error" ? "bg-loss" : "bg-neutral"
              )}
            />
          </div>
          <span className="block truncate text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
            Rapot Pro
          </span>
        </div>
      </Link>
      <div className="min-w-0 shrink-0"><SessionControls /></div>
    </header>
  )
}
