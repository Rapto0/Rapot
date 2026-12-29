"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { parseAlarmSymbols, validateTree, type AdvancedDraft } from "@/lib/advanced-alarm-form"
import { simulateAdvancedAlarm, type AdvancedAlarmSimulation, type AlarmSymbol } from "@/lib/api/advanced-alarms-api"
import { ApiError } from "@/lib/api/core"
import { fetchBistSymbols } from "@/lib/api/ops-api"

const symbolKey = (symbol: AlarmSymbol) => `${symbol.market_type}:${symbol.symbol}`
const NO_MEMBERS: AlarmSymbol[] = []
const formatTime = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" })

export function AlarmSimulationPanel({ draft, members = NO_MEMBERS }: { draft: AdvancedDraft; members?: AlarmSymbol[] }) {
    const [expanded, setExpanded] = useState(false)
    const [selection, setSelection] = useState("")
    const [result, setResult] = useState<{ key: string; data?: AdvancedAlarmSimulation; error?: string }>()
    const [pending, setPending] = useState(false)
    const request = useRef<AbortController | null>(null)
    const bist = useQuery({
        queryKey: ["alarm-symbol-catalog", "BIST"], queryFn: ({ signal }) => fetchBistSymbols(signal),
        enabled: expanded && draft.scope === "all_bist", staleTime: 300_000, retry: false,
    })
    let symbols = members
    if (draft.scope === "all_bist") symbols = (bist.data?.symbols ?? []).map(symbol => ({ symbol, market_type: "BIST" }))
    if (draft.scope === "symbols") {
        try { symbols = parseAlarmSymbols(draft.bist, draft.crypto) }
        catch { symbols = NO_MEMBERS }
    }
    const selected = symbols.find(symbol => symbolKey(symbol) === selection) ?? (symbols.length === 1 ? symbols[0] : undefined)
    const body = selected ? { ...selected, condition: draft.condition, timeframe: draft.timeframe, mode: draft.mode, cooldown_seconds: draft.cooldown_seconds } : undefined
    const key = JSON.stringify(body) ?? ""
    const current = expanded && result?.key === key ? result : undefined

    useEffect(() => () => request.current?.abort(), [key, expanded])

    async function run() {
        if (!body || request.current) return
        const controller = new AbortController()
        request.current = controller
        setPending(true)
        setResult(undefined)
        try {
            validateTree(body.condition)
            const data = await simulateAdvancedAlarm(body, controller.signal)
            if (!controller.signal.aborted) setResult({ key, data })
        } catch (cause) {
            if (!controller.signal.aborted) setResult({ key, error: cause instanceof ApiError && cause.status === 429
                ? "Simülasyon sınırı doldu. Biraz sonra tekrar deneyin."
                : cause instanceof Error ? cause.message : "Simülasyon tamamlanamadı." })
        } finally {
            if (request.current === controller) { request.current = null; setPending(false) }
        }
    }

    return <details className="space-y-2 rounded border border-border p-3" onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary className="cursor-pointer text-sm font-medium">Son 200 Mumda Simüle Et</summary>
        {expanded && <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Bir sembolün tamamlanmış mumlarında kuralın kaç kez tetikleneceğini hesaplar. Mum içi fiyat hareketleri bu ölçümün dışında kalır.</p>
            {selected?.market_type === "BIST" && <p className="text-xs text-warning">BIST simülasyonu en az 15 dakika gecikmiş, tamamlanmış mumları kullanır. Bildirim göndermez. BIST alarmları gecikmeli verilerle değerlendirilir.</p>}
            <label className="block max-w-sm space-y-1 text-xs"><span>Simülasyon sembolü</span>
                <Select value={selected ? symbolKey(selected) : ""} onChange={event => setSelection(event.target.value)}>
                    <option value="">Sembol seçin</option>
                    {symbols.map(symbol => <option key={symbolKey(symbol)} value={symbolKey(symbol)}>{symbol.symbol} · {symbol.market_type}</option>)}
                </Select>
            </label>
            {draft.scope === "all_bist" && bist.isError && <Button type="button" variant="ghost" size="sm" onClick={() => void bist.refetch()}>Sembol kataloğunu yeniden yükle</Button>}
            <Button type="button" variant="outline" disabled={!selected || pending} onClick={() => void run()}>{pending ? "Hesaplanıyor…" : "Simülasyonu çalıştır"}</Button>
            {current?.error && <p role="alert" className="text-xs text-loss">{current.error}</p>}
            {current?.data?.state === "waiting" && <p role="status" className="text-xs text-muted-foreground">{current.data.reason}</p>}
            {current?.data?.state === "ready" && <div role="status" className="space-y-1 text-xs">
                <p><strong>{current.data.triggers.length} tetik</strong> · {current.data.evaluated} / {current.data.bars} mum değerlendirildi</p>
                {current.data.last_close && <p>BIST arşivi · Son kapanış {formatTime.format(new Date(current.data.last_close))} (TSİ)</p>}
                {current.data.triggers.length > 0 && <p>Son tetik {formatTime.format(new Date(current.data.triggers.at(-1)!))} (TSİ)</p>}
            </div>}
        </div>}
    </details>
}
