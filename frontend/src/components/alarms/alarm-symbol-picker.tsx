"use client"

import { useId, useMemo, useState, type KeyboardEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fetchBistSymbols, fetchCryptoSymbols } from "@/lib/api/ops-api"
import { parseAlarmSymbols } from "@/lib/advanced-alarm-form"

const CHIP_PAGE_SIZE = 24
const SUGGESTION_LIMIT = 8

export function AlarmSymbolPicker({ market, value, other, onChange, limit = 2000 }: {
    market: "BIST" | "Kripto"
    value: string
    other: string
    onChange: (value: string) => void
    limit?: number
}) {
    const id = useId()
    const [focused, setFocused] = useState(false)
    const [opened, setOpened] = useState(false)
    const [input, setInput] = useState("")
    const [bulk, setBulk] = useState("")
    const [active, setActive] = useState(-1)
    const [visible, setVisible] = useState(CHIP_PAGE_SIZE)
    const [error, setError] = useState("")
    const [notice, setNotice] = useState("")
    const bist = market === "BIST"
    const label = bist ? "BIST sembolleri" : "Binance USDT çiftleri"
    const catalog = useQuery({
        queryKey: ["alarm-symbol-catalog", market],
        queryFn: ({ signal }) => bist ? fetchBistSymbols(signal) : fetchCryptoSymbols(signal),
        enabled: opened,
        staleTime: 300_000,
        retry: false,
    })
    const selected = useMemo(() => value.split(/[\s,;]+/).filter(Boolean), [value])
    const known = useMemo(() => new Set(catalog.data?.symbols), [catalog.data])
    const query = input.trim().toUpperCase()
    const suggestions = useMemo(() => {
        if (!query) return []
        const members = new Set(selected)
        const matches = [...known].filter(code => code.includes(query) && !members.has(code))
        return matches.filter(code => code.startsWith(query))
            .concat(matches.filter(code => !code.startsWith(query))).slice(0, SUGGESTION_LIMIT)
    }, [known, query, selected])
    const expanded = focused && suggestions.length > 0

    function add(raw: string, fromBulk = false) {
        if (!raw.trim()) return
        setNotice("")
        try {
            const added = `${value}, ${raw}`
            const parsed = parseAlarmSymbols(bist ? added : other, bist ? other : added)
            if (parsed.length > limit) throw new Error(`En fazla ${limit} sembol eklenebilir.`)
            const next = parsed.filter(row => row.market_type === market).map(row => row.symbol)
            const existing = new Set(selected)
            const outside = catalog.data ? next.filter(code => !known.has(code) && !existing.has(code)).length : 0
            onChange(next.join(", "))
            setNotice(`${Math.max(0, next.length - selected.length)} sembol eklendi.${outside ? ` ${outside} kod katalog dışında.` : ""}`)
            setError("")
            if (fromBulk) setBulk("")
            else { setInput(""); setActive(-1) }
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Semboller eklenemedi.")
        }
    }

    function keyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (event.nativeEvent.isComposing) return
        if (expanded && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault()
            const step = event.key === "ArrowDown" ? 1 : -1
            setActive(current => current < 0 && step < 0 ? suggestions.length - 1 : (current + step + suggestions.length) % suggestions.length)
        } else if (event.key === "Escape") {
            event.stopPropagation()
            setFocused(false)
            setActive(-1)
        } else if (event.key === "Enter") {
            event.preventDefault()
            add(expanded && active >= 0 ? suggestions[active] ?? input : input)
        }
    }

    return <fieldset className="min-w-0 space-y-2 rounded border border-border p-3">
        <legend className="px-1 text-sm">{label}</legend>
        <div className="flex gap-2">
            <Input role="combobox" aria-expanded={expanded} aria-autocomplete="list" aria-controls={`${id}-options`}
                aria-activedescendant={expanded && active >= 0 && active < suggestions.length ? `${id}-${active}` : undefined}
                aria-label={`${label} ara`} placeholder={bist ? "Örn. THYAO" : "Örn. BTCUSDT"} value={input}
                autoCapitalize="characters" autoComplete="off" onKeyDown={keyDown}
                onFocus={() => { setFocused(true); setOpened(true) }} onBlur={() => { setFocused(false); setActive(-1) }}
                onChange={event => { setInput(event.target.value); setFocused(true); setActive(-1); setError("") }} />
            <Button type="button" variant="outline" disabled={!input.trim()} onClick={() => add(input)}>Ekle</Button>
        </div>
        <ul id={`${id}-options`} role="listbox" aria-label={`${label} önerileri`} hidden={!expanded} className="rounded border border-border bg-surface">
            {expanded && suggestions.map((code, index) => <li id={`${id}-${index}`} key={code} role="option"
                aria-selected={index === active} onMouseDown={event => event.preventDefault()} onClick={() => add(code)}
                className="min-h-9 cursor-pointer px-3 py-2 text-sm hover:bg-muted aria-selected:bg-muted">{code}</li>)}
        </ul>
        {focused && query && catalog.isFetching && <p role="status" className="text-xs text-muted-foreground">Katalog yükleniyor…</p>}
        {opened && catalog.isError && <p className="text-xs text-muted-foreground">Katalog alınamadı. <button type="button" onClick={() => void catalog.refetch()} className="underline">Tekrar dene</button></p>}
        <p className="text-xs text-muted-foreground">{selected.length} seçili</p>
        {selected.length > 0 && <ul aria-label={`Seçili ${label.toLowerCase()}`} className="flex flex-wrap gap-1.5">
            {selected.slice(0, visible).map((code, index) => <li key={`${code}:${index}`} className="inline-flex max-w-full items-center gap-1 rounded border border-border px-2 text-xs">
                <span className="break-all">{code}</span>
                <button type="button" aria-label={`${code} kaldır`} className="min-h-8 min-w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => onChange(selected.filter((_, i) => i !== index).join(", "))}>×</button>
            </li>)}
        </ul>}
        {visible < selected.length && <Button type="button" variant="ghost" size="sm" onClick={() => setVisible(n => n + CHIP_PAGE_SIZE)}>Daha fazla göster</Button>}
        <details className="text-xs" onToggle={event => { if (event.currentTarget.open) setOpened(true) }}>
            <summary className="cursor-pointer">Toplu yapıştır</summary>
            <textarea aria-label={`${label} toplu giriş`} className="mt-2 min-h-16 w-full rounded border border-border bg-background p-2 text-sm"
                value={bulk} onChange={event => { setBulk(event.target.value); setError("") }} placeholder="Kodları boşluk, virgül veya satırla ayırın" />
            <Button type="button" size="sm" variant="outline" disabled={!bulk.trim()} onClick={() => add(bulk, true)}>Doğrula ve ekle</Button>
        </details>
        {error && <p role="alert" className="break-all text-xs text-loss">{error}</p>}
        {notice && <p role="status" className="text-xs text-muted-foreground">{notice}</p>}
    </fieldset>
}
