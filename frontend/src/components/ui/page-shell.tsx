import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

type PageShellWidth = "narrow" | "default" | "wide"

interface PageShellProps {
  children: ReactNode
  title: string
  description?: string
  label?: string
  actions?: ReactNode
  width?: PageShellWidth
  className?: string
  contentClassName?: string
}

const WIDTH_CLASS: Record<PageShellWidth, string> = {
  narrow: "max-w-[1280px]",
  default: "max-w-[1680px]",
  wide: "max-w-[1920px]",
}

function PageShell({
  children,
  title,
  description,
  label,
  actions,
  width = "default",
  className,
  contentClassName,
}: PageShellProps) {
  return (
    <div className={cn("mx-auto flex w-full flex-col gap-3.5 p-3 md:p-4", WIDTH_CLASS[width], className)}>
      <section className="relative overflow-hidden border border-border bg-surface p-4 md:px-5">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#3b82f6]/70 via-[#06b6d4]/40 to-transparent" />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {label ? <div className="label-uppercase text-[#93c5fd]">{label}</div> : null}
            <h1 className={cn("mt-1 text-lg font-semibold tracking-[-0.02em] text-foreground md:text-xl", !label && "mt-0")}>
              {title}
            </h1>
            {description ? <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      </section>
      <div className={cn("flex min-h-0 flex-1 flex-col gap-3.5", contentClassName)}>{children}</div>
    </div>
  )
}

export { PageShell }
