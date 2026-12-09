import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm border border-border bg-background text-xs font-medium tracking-[0.03em] transition-colors focus-visible:outline-none focus-visible:border-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    {
        variants: {
            variant: {
                default: "border-[var(--brand-border)] bg-[var(--brand-soft)] text-[#dbeafe] hover:bg-[rgba(59,130,246,0.24)]",
                brand: "border-[var(--brand-border)] bg-[#2563eb] text-white hover:bg-[#1d4ed8]",
                destructive: "border-loss/45 bg-loss/12 text-loss hover:bg-loss/22",
                outline: "border-border bg-surface text-foreground hover:border-[var(--border-strong)] hover:bg-raised",
                secondary: "bg-raised text-foreground hover:bg-overlay",
                ghost: "border-transparent bg-transparent text-muted-foreground hover:bg-raised hover:text-foreground",
                link: "border-transparent bg-transparent p-0 text-[#93c5fd] underline-offset-4 hover:underline",
                profit: "border-profit/40 bg-profit/12 text-profit hover:bg-profit/22",
                loss: "border-loss/40 bg-loss/12 text-loss hover:bg-loss/22",
            },
            size: {
                default: "h-8 px-3 py-1.5",
                sm: "h-7 px-2.5 py-1 text-[11px]",
                lg: "h-10 px-4 py-2 text-sm",
                icon: "h-8 w-8 p-0",
            },
        },
        defaultVariants: {
            variant: "default",
            size: "default",
        },
    }
)

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
    asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, asChild = false, ...props }, ref) => {
        const Comp = asChild ? Slot : "button"
        return (
            <Comp
                className={cn(buttonVariants({ variant, size, className }))}
                ref={ref}
                {...props}
            />
        )
    }
)
Button.displayName = "Button"

export { Button, buttonVariants }
