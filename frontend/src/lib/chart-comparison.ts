export const CHART_LAYOUTS = [
    { value: "single", label: "Tekli", comparisons: 0 },
    { value: "horizontal", label: "İkili yatay", comparisons: 1 },
    { value: "vertical", label: "İkili dikey", comparisons: 1 },
    { value: "grid", label: "Dörtlü ızgara", comparisons: 3 },
] as const

export type ChartLayout = typeof CHART_LAYOUTS[number]["value"]
export type ChartCursor = number | null

export function comparisonCount(layout: ChartLayout) {
    return CHART_LAYOUTS.find(option => option.value === layout)?.comparisons ?? 0
}

export function candleAtCursor<T extends { openAt: number }>(bars: readonly T[], unix: number, timeframe: string): T | null {
    let left = 0
    let right = bars.length
    while (left < right) {
        const middle = Math.floor((left + right) / 2)
        if (bars[middle].openAt <= unix) left = middle + 1
        else right = middle
    }
    const bar = bars[left - 1]
    if (!bar) return null
    const period = /^(\d+)(m|h|d|wk|mo)$/.exec(timeframe)
    if (!period) return bar.openAt === unix ? bar : null
    const count = Number(period[1])
    if (period[2] === "mo") {
        const date = new Date(bar.openAt * 1000)
        const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1) / 1000
        return unix < end ? bar : null
    }
    const seconds: Record<string, number> = { m: 60, h: 3600, d: 86400, wk: 604800 }
    return unix < bar.openAt + count * seconds[period[2]] ? bar : null
}

export class ChartCursorSync {
    private enabled = false
    private source: number | null = null
    private time: ChartCursor = null
    private readonly panels = new Map<number, (time: ChartCursor) => void>()

    setEnabled(enabled: boolean) {
        if (enabled === this.enabled) return
        this.enabled = enabled
        this.clear()
    }

    subscribe(panel: number, show: (time: ChartCursor) => void) {
        this.panels.set(panel, show)
        if (this.enabled && this.source !== panel && this.time !== null) show(this.time)
        return () => {
            if (this.panels.get(panel) !== show) return
            this.panels.delete(panel)
            if (this.source === panel) this.clear()
        }
    }

    publish(panel: number, time: ChartCursor) {
        if (!this.enabled || (this.source === panel && this.time === time)) return
        if (time === null) {
            if (this.source === panel) this.clear()
            return
        }
        this.source = panel
        this.time = time
        for (const [target, show] of this.panels) if (target !== panel) show(time)
    }

    private clear() {
        const source = this.source
        this.source = null
        this.time = null
        for (const [target, show] of this.panels) if (target !== source) show(null)
    }
}
