"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react"
import dynamic from "next/dynamic"
import { BIST_ALLOWED_TIMEFRAMES } from "@/lib/chart-route"
import { comparisonCount, type ChartCursorSync, type ChartLayout } from "@/lib/chart-comparison"
import { cn } from "@/lib/utils"
import type { ChartComparisonPanelProps, ComparisonInstrument } from "./chart-comparison-panel"

const ChartComparisonPanel = dynamic(() => import("./chart-comparison-panel").then(module => module.ChartComparisonPanel), { ssr: false })

type ComparisonSlot = { instrument: ComparisonInstrument | null; timeframe: string }

const DEFAULT_SLOTS: ComparisonSlot[] = [
    { instrument: null, timeframe: "15m" },
    { instrument: null, timeframe: "1h" },
    { instrument: null, timeframe: "4h" },
]

export function comparisonHeight(layout: ChartLayout, fullscreen: boolean) {
    if (layout === "single") return undefined
    if (layout === "horizontal") return fullscreen ? "h-[max(320px,calc(100dvh-12rem))]" : "h-[clamp(300px,52dvh,510px)]"
    return fullscreen ? "h-[clamp(245px,37dvh,430px)]" : "h-[clamp(245px,34dvh,370px)]"
}

interface ChartComparisonGridProps {
    bistLegacyEnabled?: boolean
    layout: ChartLayout
    primary: ComparisonInstrument
    heightClass: string | undefined
    cursor: ChartCursorSync
    session: ChartComparisonPanelProps["session"]
    catalogs: ChartComparisonPanelProps["catalogs"]
    onPromote: ChartComparisonPanelProps["onPromote"]
    children: ReactNode
}

export function ChartComparisonGrid({ layout, primary, heightClass, cursor, session, catalogs, onPromote, children, bistLegacyEnabled }: ChartComparisonGridProps) {
    const [slots, setSlots] = useState(DEFAULT_SLOTS)
    const compare = comparisonCount(layout)
    const updateSlot = (index: number, patch: Partial<ComparisonSlot>) => {
        setSlots(previous => previous.map((slot, i) => i === index ? { ...slot, ...patch } : slot))
    }

    return (
        <div className={cn("grid min-w-0 items-start", compare > 0 && "gap-2 p-2", (layout === "horizontal" || layout === "grid") && "md:grid-cols-2")}>
            <section aria-label="Ana grafik" className={cn("min-w-0", compare > 0 && "rounded border border-border/60 bg-background")}>
                {compare > 0 && <div className="flex min-h-12 items-center gap-2 border-b border-border/50 px-2 py-1.5">
                    <h2 className="truncate text-sm font-semibold">{primary.symbol}</h2>
                    <span className="shrink-0 text-xs text-muted-foreground">Ana grafik</span>
                </div>}
                {children}
            </section>
            {heightClass && slots.slice(0, compare).map((slot, index) => {
                const instrument = slot.instrument ?? primary
                return <ChartComparisonPanel key={index} panel={index + 2} instrument={instrument} linked={slot.instrument === null}
                    bistLegacyEnabled={bistLegacyEnabled}
                    timeframe={instrument.market === "BIST" && !BIST_ALLOWED_TIMEFRAMES.has(slot.timeframe) ? "1d" : slot.timeframe}
                    onInstrumentChange={value => updateSlot(index, { instrument: value })}
                    onTimeframeChange={value => updateSlot(index, { timeframe: value })}
                    onPromote={onPromote} catalogs={catalogs} session={session} cursor={cursor} heightClass={heightClass} />
            })}
        </div>
    )
}

export function useChartFullscreen() {
    const workspaceRef = useRef<HTMLDivElement>(null)
    const [fullscreen, setFullscreen] = useState(false)

    useEffect(() => {
        const syncFullscreen = () => setFullscreen(workspaceRef.current !== null && document.fullscreenElement === workspaceRef.current)
        document.addEventListener("fullscreenchange", syncFullscreen)
        return () => document.removeEventListener("fullscreenchange", syncFullscreen)
    }, [])

    const toggleFullscreen = useCallback(async () => {
        const workspace = workspaceRef.current
        if (!workspace) return

        if (document.fullscreenElement === workspace) {
            await document.exitFullscreen().catch(() => {})
        } else if (fullscreen) {
            setFullscreen(false)
        } else if (!document.fullscreenElement) {
            try {
                if (workspace.requestFullscreen) {
                    await workspace.requestFullscreen()
                    return
                }
            } catch { /* Keep the chart usable in browsers that reject native fullscreen. */ }
            setFullscreen(true)
        }
    }, [fullscreen])

    useEffect(() => {
        if (!fullscreen) return
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !event.defaultPrevented && !document.fullscreenElement) {
                setFullscreen(false)
            }
        }
        document.addEventListener("keydown", handleEscape)
        return () => document.removeEventListener("keydown", handleEscape)
    }, [fullscreen])

    return { workspaceRef, fullscreen, toggleFullscreen }
}

interface MultiChartWorkspaceProps {
    workspaceRef: Ref<HTMLDivElement>
    fullscreen: boolean
    children: ReactNode
    drawer: ReactNode
    dialogs: ReactNode
}

export function MultiChartWorkspace({ workspaceRef, fullscreen, children, drawer, dialogs }: MultiChartWorkspaceProps) {
    return (
        <div ref={workspaceRef} className={cn(
            "relative flex h-full min-h-0 flex-col overflow-y-auto rounded-sm bg-background glass-panel-intense lg:flex-row",
            fullscreen && "fixed inset-0 z-50 rounded-none",
        )}>
            <div className="flex min-h-0 min-w-0 shrink-0 flex-col lg:flex-1">{children}</div>
            {drawer}
            {dialogs}
        </div>
    )
}
