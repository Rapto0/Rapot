"use client"

import { useEffect, useState } from "react"

export function ChartCandleCountdown({ closesAt }: { closesAt: number }) {
    const [now, setNow] = useState(Date.now)

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000)
        return () => window.clearInterval(timer)
    }, [])

    const seconds = Math.max(0, Math.ceil((closesAt - now) / 1000))
    const days = Math.floor(seconds / 86_400)
    const hours = Math.floor(seconds / 3600) % 24
    const minutes = Math.floor(seconds / 60) % 60
    const remainder = seconds % 60
    const clock = (hours > 0 || days > 0 ? [hours, minutes, remainder] : [minutes, remainder])
        .map(value => String(value).padStart(2, "0")).join(":")

    return <span aria-label="Canlı mum kapanışına kalan süre" className="pointer-events-none absolute bottom-8 right-2 z-10 rounded border border-border/70 bg-card/95 px-1.5 py-0.5 font-mono text-[10px] text-foreground">
        {seconds === 0 ? "Kapanış bekleniyor" : `${days > 0 ? `${days}g ` : ""}${clock}`}
    </span>
}
