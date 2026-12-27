"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Minus, Plus, Search, X } from "lucide-react"
import { saveServerWatchlist, type AlarmSymbol, type ServerWatchlist } from "@/lib/api/advanced-alarms-api"
import { listFile, memberId, memberSearch } from "@/lib/server-watchlists"
import { cn } from "@/lib/utils"

export type ListDraft = {
    mode: "edit" | "rename" | "create" | "copy" | "import"
    name: string
    symbols: AlarmSymbol[]
    id?: string
    revision?: number
}

const titles = { edit: "Sembol ekle veya çıkar", rename: "Listeyi yeniden adlandır", create: "Yeni liste", copy: "Listeyi kopyala", import: "Listeyi içe aktar" }
const input = "min-h-10 w-full rounded-md border border-border bg-base px-3 text-sm focus:border-brand"

export function WatchlistEditor({ draft, catalog, onClose, onSave }: {
    draft: ListDraft
    catalog: AlarmSymbol[]
    onClose: () => void
    onSave: (list: ServerWatchlist) => void
}) {
    const ref = useRef<HTMLDialogElement>(null)
    const saving = useRef(false)
    const [name, setName] = useState(draft.name)
    const [rows, setRows] = useState(draft.symbols)
    const [term, setTerm] = useState("")
    const [error, setError] = useState("")
    const [busy, setBusy] = useState(false)
    const [preview, setPreview] = useState(draft.mode !== "import")
    const [membersOnly, setMembersOnly] = useState(draft.mode === "copy")
    useEffect(() => {
        const dialog = ref.current
        dialog?.showModal()
        return () => dialog?.close()
    }, [])
    const selected = new Set(rows.map(memberId))
    const matches = memberSearch(membersOnly ? rows : catalog, term)
    const isRename = draft.mode === "rename"
    const valid = preview && name.trim() && rows.length && rows.length <= 2000
    function toggle(item: AlarmSymbol) {
        const key = memberId(item)
        setRows(old => old.some(row => memberId(row) === key) ? old.filter(row => memberId(row) !== key) : [...old, item])
    }
    async function read(file: File) {
        setBusy(true)
        setPreview(false)
        setError("")
        try {
            if (file.size > 512_000) throw new Error("Dosya en fazla 500 KB olabilir.")
            const parsed = listFile(await file.text())
            const known = new Set(catalog.map(memberId))
            if (parsed.symbols.some(row => !known.has(memberId(row)))) throw new Error("Katalogda olmayan kodlar var. Piyasa listelerini kontrol edin.")
            setRows(parsed.symbols)
            setName(parsed.name)
            setMembersOnly(true)
            setPreview(true)
            setTerm("")
        } catch (err) {
            setError(err instanceof SyntaxError ? "JSON dosyası okunamadı." : err instanceof Error ? err.message : "Dosya okunamadı.")
        } finally { setBusy(false) }
    }
    async function save() {
        if (!valid || busy || saving.current) return
        saving.current = true
        setBusy(true)
        setError("")
        try {
            const saved = await saveServerWatchlist({ name: name.trim(), symbols: rows, revision: draft.revision }, draft.id)
            onSave(saved)
        } catch (err) {
            setError(err instanceof Error ? err.message : "Kaydedilemedi. Listeyi yenileyip tekrar deneyin.")
        } finally {
            saving.current = false
            setBusy(false)
        }
    }
    return <dialog ref={ref} aria-labelledby="watch-editor-title" onCancel={e => { e.preventDefault(); if (!busy) onClose() }}
        onKeyDown={e => e.stopPropagation()} className="fixed inset-0 m-auto max-h-[90dvh] w-[min(430px,94vw)] overflow-y-auto rounded-xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/60">
        <form onSubmit={e => { e.preventDefault(); void save() }} className="space-y-3 p-4">
            <div className="flex items-center justify-between">
                <h2 id="watch-editor-title" className="text-base font-semibold">{titles[draft.mode]}</h2>
                <button type="button" aria-label="Kapat" disabled={busy} onClick={onClose} className="rounded p-2 hover:bg-raised"><X className="size-4" /></button>
            </div>
            {draft.mode === "import" && <label className="block text-xs text-muted-foreground">Rapot JSON dosyası · Yeni liste olarak kaydedilir
                <input type="file" accept=".json,application/json" disabled={busy} className="mt-2 block w-full text-xs file:mr-2 file:rounded file:bg-raised file:p-2" onChange={e => {
                    const file = e.target.files?.[0]
                    if (file) void read(file)
                }} />
            </label>}
            {preview && <fieldset disabled={busy} className="space-y-3">
                {draft.mode === "edit" ? <p className="truncate text-sm font-medium text-brand">{name}</p>
                    : <input aria-label="Liste adı" value={name} maxLength={80} placeholder="Liste adı" className={input} onChange={e => setName(e.target.value)} />}
                {!isRename && <>
                    <div className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                        <input type="search" aria-label="Katalogda ara" className={cn(input, "pl-9")} placeholder="Sembol ara" value={term} onChange={e => setTerm(e.target.value)}
                            onKeyDown={e => { if (e.key === "Enter") e.preventDefault() }} /></div>
                    <div className="flex gap-2 text-xs">
                        {[false,true].map(only => <button type="button" key={String(only)} aria-pressed={membersOnly === only}
                            className="min-h-8 rounded px-3 text-muted-foreground aria-pressed:bg-brand/15 aria-pressed:text-foreground"
                            onClick={() => { setMembersOnly(only); setTerm("") }}>{only ? "Seçili (" + rows.length + ")" : "Tüm semboller"}</button>)}
                    </div>
                    <div key={String(membersOnly) + term} className="h-[min(34dvh,300px)] overflow-y-auto rounded-md border border-border">
                        {matches.map(row => {
                            const active = selected.has(memberId(row))
                            const Icon = active ? Minus : Plus
                            return <button key={memberId(row)} type="button" aria-pressed={active} onClick={() => toggle(row)}
                                className="flex min-h-10 w-full items-center gap-2 border-b border-border px-3 text-xs hover:bg-raised aria-pressed:bg-brand/10">
                                {active && <Check className="size-3 text-profit" />}<strong>{row.symbol}</strong>
                                <span className="text-muted-foreground">{row.market_type}</span>
                                <Icon className="ml-auto size-4" />
                            </button>
                        })}
                        {!matches.length && <p className="p-4 text-xs text-muted-foreground">{membersOnly && !rows.length ? "Henüz sembol seçmedin." : "Sembol bulunamadı."}</p>}
                    </div>
                    {draft.id && <p className="text-xs text-warning">Kaydettiğinde bu listeye bağlı alarmlar yeni üyeleri kullanır.</p>}
                    {!rows.length && <p className="text-xs text-muted-foreground">En az bir sembol seç.</p>}
                </>}
            </fieldset>}
            {error && <p role="alert" className="text-xs text-loss">{error}</p>}
            <div className="flex justify-end gap-2 text-sm">
                <button type="button" disabled={busy} className="rounded-md px-4 py-2 hover:bg-raised" onClick={onClose}>Vazgeç</button>
                <button disabled={busy || !valid} className="rounded-md bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-40">{busy ? "İşleniyor…" : draft.id ? "Kaydet" : "Liste oluştur"}</button>
            </div>
        </form>
    </dialog>
}
