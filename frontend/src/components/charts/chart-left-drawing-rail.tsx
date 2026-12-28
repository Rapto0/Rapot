import type { ReactNode } from "react"
import { Check, Star, X } from "lucide-react"
import { DRAWING_TOOLS, MAX_DRAWINGS, type ToolId } from "@/lib/chart-drawings"
import { cn } from "@/lib/utils"

const toolGroups = [...new Set(DRAWING_TOOLS.map((tool) => tool.group))]

interface ChartLeftDrawingRailProps {
    symbol: string
    timeframe: string
    favorites: ToolId[]
    onToggleFavorite: (tool: ToolId) => void
    drawingCount: number
    activeTool: ToolId | null
    search: { id: string; query: string; onChange: (query: string) => void } | null
    onSelectTool: (tool: ToolId) => void
    onClose: () => void
    actions: ReactNode
    children: ReactNode
}

export function ChartLeftDrawingRail({
    symbol, timeframe, favorites, onToggleFavorite, drawingCount, activeTool, search, onSelectTool, onClose, actions, children,
}: ChartLeftDrawingRailProps) {
    const query = search?.query.trim().toLocaleLowerCase("tr") ?? ""
    const matches = DRAWING_TOOLS.filter((tool) => tool.name.toLocaleLowerCase("tr").includes(query))

    return (
        <section data-drawing-rail aria-label="Çizim araçları ve nesneler" className="pointer-events-auto absolute left-2 top-2 flex max-h-[calc(100%-1rem)] w-[min(340px,calc(100%-1rem))] flex-col overflow-hidden rounded-lg border border-border bg-card/98 shadow-lg backdrop-blur">
            <header className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Çizim araçları</h3>
                    <p className="text-xs text-muted-foreground">{symbol} · {timeframe} · {drawingCount}/{MAX_DRAWINGS} çizim</p>
                </div>
                <button type="button" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                    onClick={onClose} aria-label="Çizim araçlarını kapat"><X size={16} /></button>
            </header>
            {actions}
            <div className="min-h-0 overflow-y-auto overscroll-contain p-3">
                {children}
                {search && (
                    <>
                        <label className="sr-only" htmlFor={search.id}>Çizim aracı ara</label>
                        <input id={search.id} className="mb-3 h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
                            placeholder="Araç ara: Fibonacci, kanal…" value={search.query} onChange={(event) => search.onChange(event.target.value)} />
                        {matches.length === 0 && <p role="status" className="text-xs text-muted-foreground">Eşleşen çizim aracı yok.</p>}
                        {toolGroups.map((group) => {
                            const tools = matches.filter((tool) => tool.group === group)
                            if (!tools.length) return null
                            return (
                                <details key={group} open={!!query || group === toolGroups[0]} className="mb-2 border-t border-border/40">
                                    <summary className="cursor-pointer py-2 text-xs font-medium text-muted-foreground hover:text-primary">{group} · {tools.length}</summary>
                                    <div className="grid grid-cols-2 gap-1">
                                        {tools.map((tool) => (
                                            <div key={tool.id} className="flex gap-0.5">
                                            <button type="button" aria-label={tool.name + " favori"} aria-pressed={favorites.includes(tool.id)}
                                                onClick={() => onToggleFavorite(tool.id)} className="px-1 text-muted-foreground aria-pressed:text-amber-300">
                                                <Star size={14} fill={favorites.includes(tool.id) ? "currentColor" : "none"} />
                                            </button>
                                            <button type="button" aria-pressed={activeTool === tool.id} title={tool.hint}
                                                className={cn("flex min-h-9 flex-1 items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-primary",
                                                    activeTool === tool.id ? "border-primary/50 bg-primary/10 text-primary" : "border-border/50 text-foreground hover:border-primary/50 hover:bg-primary/10")}
                                                onClick={() => onSelectTool(tool.id)}>
                                                <span className="min-w-0 flex-1">{tool.name}</span>
                                                {activeTool === tool.id && <Check size={12} />}
                                            </button>
                                            </div>
                                        ))}
                                    </div>
                                </details>
                            )
                        })}
                    </>
                )}
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Çizimler bu tarayıcıda, sembol ve periyoda göre saklanır. Ctrl Z ile geri alın, Ctrl Shift Z ile yineleyin, Delete ile silin, Escape ile iptal edin.</p>
            </div>
        </section>
    )
}
