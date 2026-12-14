"use client"

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { TradeCurrency, TradePnlPoint } from "@/lib/api/types"
import { formatMetric } from "@/lib/metric-display"

const compactAmount = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 2 })
const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" })
const month = new Intl.DateTimeFormat("tr-TR", { month: "short", year: "2-digit", timeZone: "Europe/Istanbul" })
const tooltipTime = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" })

export function TradePnlCurve({ data, currency }: { data: TradePnlPoint[]; currency: TradeCurrency }) {
    const wideRange = (data.at(-1)?.time ?? 0) - (data[0]?.time ?? 0) > 365 * 86_400_000
    const axisDate = wideRange ? month : day
    const color = currency === "TRY" ? "var(--chart-1)" : "var(--chart-3)"
    return <div role="group" className="h-56 min-w-0 sm:h-64" aria-label={`${currency} kümülatif PnL grafiği`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={data} accessibilityLayer margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border-strong)" strokeDasharray="3 4" />
                <XAxis dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]} tickCount={4}
                    minTickGap={24} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    tickFormatter={value => axisDate.format(value)} />
                <YAxis width={63} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    tickFormatter={value => compactAmount.format(value)} />
                <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.55} />
                <Tooltip contentStyle={{ background: "var(--bg-overlay)", borderColor: "var(--border-strong)", fontSize: 12 }}
                    labelFormatter={value => typeof value === "number" ? `${tooltipTime.format(value)} TSİ` : ""}
                    formatter={value => [typeof value === "number" ? `${formatMetric(value, 2, true)} ${currency}` : "—", "Kümülatif PnL"]} />
                <Area type="stepAfter" dataKey="pnl" baseValue={0} stroke={color} strokeWidth={2}
                    fill={color} fillOpacity={0.14} dot={false} isAnimationActive={false} />
            </AreaChart>
        </ResponsiveContainer>
    </div>
}
