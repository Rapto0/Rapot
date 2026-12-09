import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
    "inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase transition-colors focus:outline-none focus:ring-0",
    {
        variants: {
            variant: {
                default: "border-border bg-raised text-foreground",
                secondary: "border-border bg-base text-muted-foreground",
                destructive: "border-loss/35 bg-loss/12 text-loss",
                outline: "border-border bg-transparent text-foreground",
                profit: "border-profit/35 bg-profit/12 text-profit",
                loss: "border-loss/35 bg-loss/12 text-loss",
                long: "border-profit/35 bg-profit/12 text-profit",
                short: "border-loss/35 bg-loss/12 text-loss",
                warning: "border-warning/35 bg-warning/12 text-warning",
                brand: "border-[var(--brand-border)] bg-[var(--brand-soft)] text-[#93c5fd]",
                bist: "border-amber-500/35 bg-amber-500/12 text-amber-300",
                crypto: "border-cyan-500/35 bg-cyan-500/12 text-cyan-300",
                combo: "border-violet-500/35 bg-violet-500/12 text-violet-300",
                hunter: "border-blue-500/35 bg-blue-500/12 text-blue-300",
            },
        },
        defaultVariants: {
            variant: "default",
        },
    }
)

export interface BadgeProps
    extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> { }

function Badge({ className, variant, ...props }: BadgeProps) {
    return (
        <div className={cn(badgeVariants({ variant }), className)} {...props} />
    )
}

export { Badge, badgeVariants }
