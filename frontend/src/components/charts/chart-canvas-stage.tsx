import type { ReactNode, Ref } from "react"
import { Eye, Settings2, Trash2 } from "lucide-react"
import { IconButton } from "@/components/ui/icon-button"
import { cn } from "@/lib/utils"
import { ChartDataError } from "./chart-data-error"
import { ChartCandleCountdown } from "./chart-candle-countdown"
import type { ActiveIndicator } from "./chart-constants"

interface ChartCanvasStageProps {
    containerRef: Ref<HTMLDivElement>
    overlays: ActiveIndicator[]
    hasIndicatorPanes: boolean
    fullscreen: boolean
    heightClass?: string
    hasCandles: boolean
    loading: boolean
    fetching: boolean
    error: string | null
    closesAt?: number | null
    onRetry: () => void
    onToggleIndicator: (id: string) => void
    onOpenIndicator: (id: string) => void
    onRemoveIndicator: (id: string) => void
    controls: ReactNode
    drawingTools: ReactNode
}

export function ChartCanvasStage({
    containerRef, overlays, hasIndicatorPanes, fullscreen, heightClass, hasCandles, loading, fetching, error,
    onRetry, onToggleIndicator, onOpenIndicator, onRemoveIndicator, drawingTools, controls, closesAt,
}: ChartCanvasStageProps) {
    return <>
        {error !== null && hasCandles && (
            <ChartDataError mode="refresh" message={error}
                fetching={fetching} onRetry={onRetry} />
        )}
        <div className={cn(
            "relative shrink-0 overflow-hidden",
            heightClass ?? (fullscreen ? "min-h-[320px] h-[calc(100dvh-11rem)]" : "h-[clamp(320px,58dvh,560px)]"),
            hasIndicatorPanes && "mb-3",
        )}>
            {overlays.length > 0 && (
                <div className="absolute left-3 top-3 z-20 flex max-h-[50%] max-w-[75%] flex-wrap gap-1 overflow-auto pointer-events-none">
                    {overlays.map((ind) => (
                        <div key={ind.id} className="pointer-events-auto flex items-center gap-2 rounded-sm border border-border/50 bg-background/80 px-2 py-1 backdrop-blur-sm">
                            <span className="text-xs font-medium" style={{color:ind.color}}>{ind.meta.shortName} {ind.params.period}</span>
                            <IconButton
                                onClick={() => onToggleIndicator(ind.id)}
                                className="text-muted-foreground hover:text-foreground"
                                label={`${ind.meta.shortName} göstergesini gizle`}
                            >
                                <Eye className="h-3.5 w-3.5" />
                            </IconButton>
                            {ind.meta.paramSchema && ind.meta.paramSchema.length > 0 && (
                                <IconButton
                                    onClick={() => onOpenIndicator(ind.id)}
                                    className="text-muted-foreground hover:text-primary"
                                    label={`${ind.meta.shortName} ayarlarını aç`}
                                >
                                    <Settings2 className="h-3.5 w-3.5" />
                                </IconButton>
                            )}
                            <IconButton
                                onClick={() => onRemoveIndicator(ind.id)}
                                className="text-muted-foreground hover:text-loss"
                                label={`${ind.meta.shortName} göstergesini kaldır`}
                            >
                                <Trash2 className="h-3.5 w-3.5" />
                            </IconButton>
                        </div>
                    ))}
                </div>
            )}

            {loading && !hasCandles && (
                <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm z-10 pointer-events-none">
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-10 h-10 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                        <span className="text-sm text-muted-foreground">Grafik yükleniyor...</span>
                    </div>
                </div>
            )}
            {error !== null && !loading && !hasCandles && (
                <ChartDataError mode="fatal" message={error}
                    fetching={fetching} onRetry={onRetry} />
            )}
            <div
                ref={containerRef}
                className="w-full h-full cursor-crosshair"
                style={{ touchAction: 'none' }}
            />

            {closesAt != null && <ChartCandleCountdown closesAt={closesAt} />}
            {drawingTools}
            {controls}
        </div>
        <button type="button" aria-label="Fiyat paneli yüksekliği" title="Sürükleyin veya ok tuşlarını kullanın"
            className="block h-2 w-full cursor-row-resize touch-none border-y border-border bg-muted/40 hover:bg-primary/40"
            onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={event => {
                const target = event.currentTarget.previousElementSibling as HTMLElement
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
                target.style.setProperty("height", Math.max(220, Math.min(window.innerHeight, event.clientY - target.getBoundingClientRect().top)) + "px")
            }}
            onKeyDown={event => {
                if (!["ArrowUp", "ArrowDown"].includes(event.key)) return
                event.preventDefault()
                const target = event.currentTarget.previousElementSibling as HTMLElement
                target.style.setProperty("height", Math.max(220, Math.min(window.innerHeight, target.offsetHeight + (event.key === "ArrowUp" ? -20 : 20))) + "px")
            }}
            onDoubleClick={event => (event.currentTarget.previousElementSibling as HTMLElement).style.removeProperty("height")} />
    </>
}
