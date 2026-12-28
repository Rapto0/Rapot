import { X } from "lucide-react"
import { IconButton } from "@/components/ui/icon-button"
import type { ActiveIndicator } from "./chart-constants"

interface IndicatorSettingsDialogProps {
    indicator: ActiveIndicator
    params: Record<string, number>
    color: string
    onColor: (color: string) => void
    onClose: () => void
    onChange: (key: string, value: number) => void
    onReset: () => void
    onApply: () => void
}

export function IndicatorSettingsDialog({
    indicator, params, color, onColor, onClose, onChange, onReset, onApply,
}: IndicatorSettingsDialogProps) {
    return (
        <div onPointerDown={event => { if (event.currentTarget === event.target) onClose() }} onKeyDown={event => { if (event.key === "Escape") onClose() }} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div role="dialog" aria-label="İndikatör Ayarları" className="w-full max-w-2xl rounded-sm border border-border/50 bg-background">
                <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
                    <div>
                        <div className="text-sm text-muted-foreground">İndikatör Ayarları</div>
                        <div className="text-lg font-semibold">{indicator.meta.name}</div>
                    </div>
                    <IconButton
                        onClick={onClose}
                        className="rounded-sm p-2 text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                        label="İndikatör ayarlarını kapat"
                    >
                        <X className="h-4 w-4" />
                    </IconButton>
                </div>

                <div className="grid max-h-[65vh] gap-4 overflow-y-auto p-4 md:grid-cols-2">
                    <label className="flex items-center gap-3 text-sm">Çizgi rengi
                        <input autoFocus type="color" value={color} onChange={event => onColor(event.target.value)} />
                    </label>
                    {(indicator.meta.paramSchema || []).map((schema) => {
                        const currentValue = params[schema.key]
                            ?? indicator.params[schema.key]
                            ?? indicator.meta.defaultParams[schema.key]
                            ?? schema.min
                        const step = schema.step ?? 1
                        const updateSchemaValue = (rawValue: number) => {
                            const clamped = Math.min(schema.max, Math.max(schema.min, rawValue))
                            onChange(schema.key, step === 1 ? Math.round(clamped) : clamped)
                        }
                        return (
                            <div key={schema.key} className="rounded-sm border border-border/30 bg-muted/10 p-3">
                                <div className="mb-2 flex items-center justify-between">
                                    <span className="text-sm font-medium">{schema.label}</span>
                                    <span className="text-xs text-muted-foreground">{currentValue}</span>
                                </div>
                                <input
                                    type="range"
                                    aria-label={`${schema.label} kaydırıcısı`}
                                    min={schema.min}
                                    max={schema.max}
                                    step={step}
                                    value={currentValue}
                                    onChange={(e) => updateSchemaValue(Number(e.target.value))}
                                    className="mb-2 w-full"
                                />
                                <input
                                    type="number"
                                    aria-label={schema.label}
                                    min={schema.min}
                                    max={schema.max}
                                    step={step}
                                    value={currentValue}
                                    onChange={(e) => {
                                        const parsed = Number(e.target.value)
                                        if (Number.isNaN(parsed)) return
                                        updateSchemaValue(parsed)
                                    }}
                                    className="w-full rounded-sm border border-border/40 bg-background px-2 py-1 text-sm outline-none focus:border-primary/50"
                                />
                            </div>
                        )
                    })}
                </div>

                <div className="flex items-center justify-between border-t border-border/40 px-4 py-3">
                    <button
                        onClick={onReset}
                        className="rounded-sm border border-border/40 px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                    >
                        Varsayılanlara Dön
                    </button>
                    <button
                        onClick={onApply}
                        className="rounded-sm bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                    >
                        Uygula
                    </button>
                </div>
            </div>
        </div>
    )
}
