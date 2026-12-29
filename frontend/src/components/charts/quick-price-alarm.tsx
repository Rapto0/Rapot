"use client"

import { useRef, useState } from "react"
import { emptyAdvancedDraft, isCustomTimeframe, writeFromAdvancedDraft } from "@/lib/advanced-alarm-form"
import { saveAdvancedAlarm } from "@/lib/api/advanced-alarms-api"
import type { MarketType } from "./chart-constants"

export function QuickPriceAlarm({ symbol, market, price, timeframe, onClose }: {
    symbol: string
    market: MarketType
    price: number
    timeframe: string
    onClose: () => void
}) {
    const [value, setValue] = useState(String(price))
    const [above, setAbove] = useState(true)
    const [message, setMessage] = useState("")
    const [complete, setComplete] = useState(false)
    const [pending, setPending] = useState(false)
    const busy = useRef(false)
    const period = isCustomTimeframe(timeframe) ? timeframe : timeframe.replace(/^(\d+)h$/, (_, hours) => String(Number(hours) * 60)).replace(/wk$/, "W").replace(/mo$/, "M").replace(/d$/, "D")
    const input = "mt-1 h-10 w-full rounded border border-border bg-background px-3"
    async function submit() {
        if (busy.current || complete) return
        const level = Number(value)
        if (!Number.isFinite(level) || level <= 0) { setMessage("Sıfırdan büyük bir fiyat girin."); return }
        setPending(true)
        setMessage("")
        busy.current = true
        try {
            const request = writeFromAdvancedDraft({
                ...emptyAdvancedDraft("price"),
                name: symbol + " " + (above ? "≥ " : "≤ ") + level,
                timeframe: isCustomTimeframe(period) ? period : "1m",
                bist: market === "BIST" ? symbol : "",
                crypto: market === "Kripto" ? symbol : "",
                condition: { left: { field: "price" }, op: above ? "gte" : "lte", right: level },
            })
            await saveAdvancedAlarm(request)
            setComplete(true)
            setMessage("Alarm kaydedildi. Alarmlar ekranında izleyebilirsiniz.")
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Alarm kaydedilemedi.")
        } finally {
            setPending(false)
            busy.current = false
        }
    }
    return <div className="fixed inset-0 z-[60] flex justify-end bg-black/40"
        onPointerDown={event => { if (!pending && event.currentTarget === event.target) onClose() }}
        onKeyDown={event => { if (!pending && event.key === "Escape") onClose() }}>
        <form role="dialog" aria-label="Fiyat alarmı" className="w-full max-w-sm space-y-4 overflow-auto border-l border-border bg-surface p-5 text-sm shadow-xl"
            onSubmit={event => { event.preventDefault(); void submit() }}>
            <h2 className="text-base font-semibold">{symbol} · Fiyat alarmı</h2>
            {!complete && <>
                <label className="block">Koşul
                    <select className={input} value={above ? "gte" : "lte"} onChange={event => setAbove(event.target.value === "gte")}>
                        <option value="gte">Fiyat eşikte veya üzerinde</option>
                        <option value="lte">Fiyat eşikte veya altında</option>
                    </select>
                </label>
                <label className="block">Fiyat ({market === "BIST" ? "TRY" : "USDT"})
                    <input autoFocus required className={input} type="number" min="0" step="any" value={value} onChange={event => setValue(event.target.value)} />
                </label>
                <p className="text-xs text-muted-foreground">Koşula girişte tetiklenir. Bekleme süresi 60 saniye. Telegram bildirimi kapalı.</p>
                {market === "BIST" && <p className="text-xs text-amber-300">Fiyat alarmı en az 15 dk gecikmeli mumların son fiyatını kontrol eder. İki gözlem arasındaki geçici hareketler kaçabilir.</p>}
            </>}
            {message && <p role="status">{message}</p>}
            <div className="flex justify-between gap-3">
                <button type="button" disabled={pending} className="rounded border border-border px-3 py-2" onClick={onClose}>{complete ? "Kapat" : "Vazgeç"}</button>
                {!complete && <button disabled={pending} className="rounded bg-primary px-3 py-2 font-semibold text-primary-foreground">{pending ? "Kaydediliyor…" : "Alarmı kaydet"}</button>}
            </div>
        </form>
    </div>
}
