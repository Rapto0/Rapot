"use client"

import { useRef, useState, type ChangeEvent, type FormEvent } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Download, FileUp, Pencil, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageShell } from "@/components/ui/page-shell"
import { API_BASE_URL, ApiError, fetchApi } from "@/lib/api/core"
import { getSessionGeneration } from "@/lib/auth/session"
import {
  exportResearchTemplates, parseResearchImport, researchSymbolLinks, researchSymbols,
  researchTemplateFromInput, type ResearchTemplate, type SavedResearchTemplate,
} from "@/lib/research-templates"
import type { TrackerMarket } from "@/lib/rsi-tracker"

const savedUrl = `${API_BASE_URL}/research/saved`
const panel = "min-w-0 space-y-3 border border-border bg-surface p-4"
const field = "block space-y-1.5 text-xs font-medium"
const inputClass = "h-10"
const selectClass = "h-10 w-full rounded-sm border border-input bg-input px-2 text-sm focus-visible:border-ring focus-visible:outline-none"

function SymbolLinks({ params }: { params: ResearchTemplate["params"] }) {
  const candidates = researchSymbols(params)
  const [symbol, setSymbol] = useState(candidates[0]?.symbol ?? "")
  const [market, setMarket] = useState<TrackerMarket>(candidates[0]?.market ?? "BIST")
  const links = researchSymbolLinks(symbol, market)

  return <section className="space-y-3 border-t border-border pt-4" aria-labelledby="research-symbol-links">
    <h3 id="research-symbol-links" className="text-sm font-semibold">Sembolü başka ekranda aç</h3>
    {candidates.length > 1 && <label className={field}>
      Şablondaki semboller
      <select className={selectClass} value={candidates.findIndex(item => item.symbol === symbol && item.market === market)}
        onChange={event => {
          const candidate = candidates[Number(event.target.value)]
          if (candidate) { setSymbol(candidate.symbol); setMarket(candidate.market) }
        }}>
        <option value={-1} disabled>Elle girilen sembol</option>
        {candidates.map((item, index) => <option key={`${item.market}:${item.symbol}`} value={index}>{item.symbol} · {item.market}</option>)}
      </select>
    </label>}
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] gap-3">
      <label className={field}>
        Sembol
        <Input className={inputClass} placeholder="THYAO, BTCUSDT" value={symbol}
          onChange={event => setSymbol(event.target.value.toUpperCase())} maxLength={20} autoComplete="off" />
      </label>
      <label className={field}>
        Piyasa
        <select className={selectClass} value={market} onChange={event => setMarket(event.target.value === "Kripto" ? "Kripto" : "BIST")}>
          <option value="BIST">BIST</option><option value="Kripto">Kripto</option>
        </select>
      </label>
    </div>
    {!links && <p className="text-xs text-muted-foreground">Ekran bağlantıları için geçerli bir sembol girin.</p>}
    <div className="flex flex-wrap gap-2">
      {links ? <>
        <Button asChild className={inputClass}><Link href={links.chart} prefetch={false}>Grafikte aç</Link></Button>
        <Button asChild className={inputClass}><Link href={links.ai} prefetch={false}>AI’da aç</Link></Button>
        <Button asChild className={inputClass}><Link href={links.tracker} prefetch={false}>Takipçi’de aç</Link></Button>
      </> : <>
        <Button disabled className={inputClass}>Grafikte aç</Button>
        <Button disabled className={inputClass}>AI’da aç</Button>
        <Button disabled className={inputClass}>Takipçi’de aç</Button>
      </>}
    </div>
  </section>
}

interface Draft {
  name: string
  operation: string
  source: string
  original?: SavedResearchTemplate
}

function templateDraft(item?: SavedResearchTemplate): Draft {
  return { name: item?.name ?? "", operation: item?.operation ?? "search",
    source: JSON.stringify(item?.params ?? {}, null, 2), original: item }
}

function downloadTemplates(items: ResearchTemplate[]) {
  const file = new Blob([exportResearchTemplates(items)], { type: "application/json;charset=utf-8" })
  const url = URL.createObjectURL(file)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = items.length === 1 ? "rapot-sablon.json" : "rapot-sablonlar.json"
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ResearchWorkspace({ sessionKey }: { sessionKey: string }) {
  const queryClient = useQueryClient()
  const queryKey = ["research-saved", sessionKey]
  const saved = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchApi<SavedResearchTemplate[]>(savedUrl, { signal }),
    retry: false,
  })
  const [selectedId, setSelectedId] = useState("")
  const [search, setSearch] = useState("")
  const [operation, setOperation] = useState("")
  const [draft, setDraft] = useState<Draft | null>(null)
  const [preview, setPreview] = useState<{ filename: string, items: ResearchTemplate[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [conflict, setConflict] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const writeLock = useRef(false)
  const templates = saved.data ?? []
  const selected = templates.find(item => item.id === selectedId) ?? templates[0]

  function openEditor(item?: SavedResearchTemplate) {
    setError("")
    setMessage("")
    setConflict(false)
    setDraft(templateDraft(item))
  }

  async function write(url: string, method: "POST" | "PUT" | "DELETE", body: unknown, success: string) {
    if (writeLock.current) return
    writeLock.current = true
    setBusy(true)
    setError("")
    setMessage("")
    setConflict(false)
    const generation = getSessionGeneration()
    try {
      const result = await fetchApi<SavedResearchTemplate | SavedResearchTemplate[]>(url, { method, body: JSON.stringify(body) })
      await queryClient.cancelQueries({ queryKey, exact: true })
      if (getSessionGeneration() !== generation) return
      const items = Array.isArray(result) ? result : [result]
      queryClient.setQueryData<SavedResearchTemplate[]>(queryKey, (previous = []) => [
        ...(method === "DELETE" ? [] : items),
        ...previous.filter(item => !items.some(savedItem => savedItem.id === item.id)),
      ])
      setSelectedId(method === "DELETE" ? "" : items[0].id)
      setDraft(null)
      setPreview(null)
      setMessage(success)
      await queryClient.invalidateQueries({ queryKey, exact: true })
    } catch (cause) {
      if (getSessionGeneration() !== generation) return
      setError(cause instanceof ApiError ? cause.message : "Şablonlar kaydedilemedi.")
      if (cause instanceof ApiError && [409, 404].includes(cause.status) && method !== "POST") {
        setConflict(method === "PUT")
        await queryClient.invalidateQueries({ queryKey, exact: true })
      }
    } finally {
      setBusy(false)
      writeLock.current = false
    }
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    try {
      const template = researchTemplateFromInput(draft.name, draft.operation, draft.source)
      if (draft.original) {
        void write(`${savedUrl}/${encodeURIComponent(draft.original.id)}`, "PUT",
          { ...template, expected_updated_at: draft.original.updated_at }, "Şablon güncellendi.")
      } else {
        void write(savedUrl, "POST", template, "Şablon kaydedildi.")
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Şablonu kontrol edin.")
    }
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ""
    if (!file) return
    setBusy(true)
    setError("")
    setMessage("")
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error("JSON dosyası en fazla 16 MiB olabilir.")
      setPreview({ filename: file.name, items: parseResearchImport(await file.text()) })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "JSON dosyası okunamadı.")
    } finally {
      setBusy(false)
    }
  }

  const latest = draft?.original ? templates.find(item => item.id === draft.original?.id) : undefined
  const operations = [...new Set(templates.map(item => item.operation))]
  const filter = search.trim().toLocaleLowerCase("tr-TR")
  const matching = templates.filter(item => (!operation || item.operation === operation) &&
    (!filter || `${item.name} ${JSON.stringify(item.params)}`.toLocaleLowerCase("tr-TR").includes(filter)))
  const pendingAction = busy || Boolean(draft || preview)

  return <PageShell label="Kişisel çalışma alanı" title="Araştırma Merkezi" actions={
    <div className="flex flex-wrap gap-2">
      <Button type="button" className={inputClass} disabled={pendingAction} onClick={() => openEditor()}><Plus />Yeni şablon</Button>
      <Button type="button" className={inputClass} variant="outline" disabled={pendingAction} onClick={() => fileInput.current?.click()}>
        <FileUp />JSON içe aktar
      </Button>
      <Button type="button" className={inputClass} variant="outline" disabled={!templates.length || pendingAction}
        onClick={() => downloadTemplates(templates)}><Download />Tümünü dışa aktar</Button>
      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={readFile} />
    </div>
  }>
    {error && <p role="alert" className="border border-loss/40 bg-loss/10 p-3 text-sm text-loss">{error}</p>}
    {message && <p role="status" className="border border-border bg-surface p-3 text-sm">{message}</p>}
    {preview && <section className={panel} aria-labelledby="research-import">
      <h2 id="research-import" className="text-sm font-semibold">İçe aktarma önizlemesi</h2>
      <p className="break-all text-xs text-muted-foreground">{preview.filename} · {preview.items.length} yeni şablon</p>
      <ul className="max-h-36 list-inside list-disc overflow-auto text-sm">
        {preview.items.map((item, index) => <li className="break-words" key={index}>{item.name} · {item.operation}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button className={inputClass} disabled={busy} onClick={() => void write(`${savedUrl}/import`, "POST",
          { templates: preview.items }, `${preview.items.length} şablon içe aktarıldı.`)}>İçe aktarmayı onayla</Button>
        <Button className={inputClass} variant="ghost" disabled={busy} onClick={() => { setError(""); setPreview(null) }}>Vazgeç</Button>
      </div>
    </section>}
    <div className="grid items-start gap-3 md:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)]">
      <section className={panel} aria-labelledby="saved-research">
        <h2 id="saved-research" className="text-sm font-semibold">Kayıtlı şablonlar <span className="ml-1 font-normal text-muted-foreground">{saved.data?.length}</span></h2>
        {saved.isPending && <p role="status" className="text-sm text-muted-foreground">Şablonlar yükleniyor…</p>}
        {saved.isError && <div className="space-y-2">
          <p role="alert" className="text-sm text-loss">Kayıtlı şablonlar yenilenemedi.</p>
          <Button className={inputClass} variant="outline" onClick={() => void saved.refetch()}>Yeniden yükle</Button>
        </div>}
        {saved.data?.length === 0 && <p className="text-sm text-muted-foreground">Henüz kayıtlı şablon yok.</p>}
        {!!templates.length && <div className="grid gap-2">
          <Input type="search" className={inputClass} aria-label="Şablonlarda ara" placeholder="Şablonlarda ara…"
            value={search} onChange={event => setSearch(event.target.value)} />
          <select className={selectClass} aria-label="İşlem türü filtresi" value={operation} onChange={event => setOperation(event.target.value)}>
            <option value="">Tüm işlem türleri</option>
            {operations.map(value => <option key={value}>{value}</option>)}
          </select>
        </div>}
        {!!templates.length && !matching.length && <p className="text-xs text-muted-foreground">Filtreye uyan şablon yok.</p>}
        <ul className="max-h-[33rem] space-y-1 overflow-auto">
          {matching.map(item => <li key={item.id}>
            <button type="button" aria-current={item.id === selected?.id ? "true" : undefined}
              disabled={pendingAction} onClick={() => { setSelectedId(item.id); setMessage(""); setError("") }}
              className="w-full break-words rounded-sm border border-transparent px-3 py-2 text-left text-sm hover:bg-raised aria-current:border-border aria-current:bg-raised disabled:cursor-default focus-visible:border-ring focus-visible:outline-none">
              <span className="block font-medium">{item.name}</span>
              <span className="block text-xs text-muted-foreground">{item.operation}</span>
            </button>
          </li>)}
        </ul>
      </section>
      {draft ? <form className={panel} onSubmit={saveDraft} aria-labelledby="research-editor">
        <h2 id="research-editor" className="text-sm font-semibold">{draft.original ? "Şablonu düzenle" : "Yeni şablon"}</h2>
        <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className={field}>Şablon adı
            <Input className={inputClass} autoFocus required maxLength={80} value={draft.name}
              onChange={event => setDraft({ ...draft, name: event.target.value })} />
          </label>
          <label className={field}>İşlem türü
            <Input className={inputClass} required maxLength={80} value={draft.operation}
              onChange={event => setDraft({ ...draft, operation: event.target.value })} />
          </label>
          <label className={`${field} sm:col-span-2`}>Parametreler (JSON)
            <textarea rows={9} spellCheck={false} value={draft.source} onChange={event => setDraft({ ...draft, source: event.target.value })}
              className="block min-h-32 w-full rounded-sm border border-input bg-input p-2 font-mono text-sm focus-visible:border-ring focus-visible:outline-none" />
          </label>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className={inputClass} disabled={busy || conflict}>Kaydet</Button>
          <Button type="button" variant="ghost" className={inputClass} disabled={busy}
            onClick={() => { setError(""); setDraft(null) }}>Vazgeç</Button>
          {conflict && latest && latest.updated_at !== draft.original?.updated_at && <Button type="button" className={inputClass}
            variant="outline" disabled={busy} onClick={() => openEditor(latest)}>Taslağı bırak ve son kaydı aç</Button>}
        </div>
      </form> : selected && <section className={panel} aria-labelledby="research-details">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="research-details" className="break-words text-base font-semibold">{selected.name}</h2>
            <p className="break-words text-xs text-muted-foreground">{selected.operation}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className={inputClass} variant="outline" disabled={pendingAction} onClick={() => openEditor(selected)}><Pencil />Düzenle</Button>
            <Button className={inputClass} variant="outline" disabled={pendingAction}
              onClick={() => downloadTemplates([selected])}><Download />JSON dışa aktar</Button>
            <Button className={inputClass} variant="outline" disabled={pendingAction} onClick={() => {
              const clipboard = navigator.clipboard
              if (!clipboard) {
                setError("Şablon panoya kopyalanamadı.")
                return
              }
              void clipboard.writeText(exportResearchTemplates([selected]))
                .then(() => { setError(""); setMessage("Şablon JSON olarak kopyalandı.") })
                .catch(() => setError("Şablon panoya kopyalanamadı."))
            }}>JSON kopyala</Button>
            <Button className={inputClass} variant="outline" disabled={pendingAction || !!draft || !!preview} onClick={() => {
              if (!window.confirm(`“${selected.name}” şablonu kalıcı olarak silinsin mi?`)) return
              const revision = encodeURIComponent(selected.updated_at)
              void write(`${savedUrl}/${encodeURIComponent(selected.id)}?expected_updated_at=${revision}`,
                "DELETE", undefined, "Şablon silindi.")
            }}>Şablonu sil</Button>
          </div>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer py-1.5">Şablon parametreleri</summary>
          <dl className="mt-2 max-h-64 divide-y divide-border overflow-auto rounded-sm border border-border bg-background text-xs">
            {Object.entries(selected.params).map(([key, value]) => <div key={key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 p-2">
              <dt className="break-words font-medium">{key}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{JSON.stringify(value, null, 2)}</dd>
            </div>)}
          </dl>
        </details>
        <SymbolLinks key={`${selected.id}:${selected.updated_at}`} params={selected.params} />
      </section>}
    </div>
  </PageShell>
}
