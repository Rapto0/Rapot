import { cn } from "@/lib/utils"

type RibbonTone = "profit" | "loss" | "neutral" | "brand" | "warning"

interface KpiRibbonItem {
  label: string
  value: string
  hint?: string
  tone?: RibbonTone
}

interface KpiRibbonProps {
  items: KpiRibbonItem[]
  columnsClassName?: string
  className?: string
}

function KpiRibbon({ items, columnsClassName, className }: KpiRibbonProps) {
  return (
    <section
      className={cn(
        "grid min-h-[68px] shrink-0 border border-border bg-surface",
        columnsClassName ?? "grid-cols-2 md:grid-cols-4",
        className
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="relative flex min-w-0 flex-col justify-center gap-1 border-b border-r border-border px-3.5 py-2.5 last:border-r-0 md:border-b-0"
        >
          {item.tone ? (
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-x-0 top-0 h-[2px]",
                item.tone === "profit" && "bg-profit/70",
                item.tone === "loss" && "bg-loss/70",
                item.tone === "neutral" && "bg-neutral/70",
                item.tone === "brand" && "bg-[#3b82f6]/80",
                item.tone === "warning" && "bg-amber-500/80"
              )}
            />
          ) : null}
          <span className="label-uppercase">{item.label}</span>
          <span
            className={cn(
              "mono-numbers truncate text-lg font-semibold leading-tight",
              item.tone === "profit" && "text-profit",
              item.tone === "loss" && "text-loss",
              item.tone === "neutral" && "text-neutral",
              item.tone === "brand" && "text-[#93c5fd]",
              item.tone === "warning" && "text-amber-300"
            )}
          >
            {item.value}
          </span>
          {item.hint ? <span className="truncate text-[11px] text-muted-foreground">{item.hint}</span> : null}
        </div>
      ))}
    </section>
  )
}

export type { KpiRibbonItem, RibbonTone }
export { KpiRibbon }
