"use client"

import { useEffect, useState } from "react"
import { ActionDialog } from "@/components/ui/action-dialog"
import { Button } from "@/components/ui/button"
import { DEFAULTS, readTerminalPreferences, saveTerminalPreferences, type TerminalPreferences } from "@/lib/terminal-preferences"
import { BIST_ALLOWED_TIMEFRAMES } from "@/lib/chart-route"
import { applyDrawingPlan, drawingInventory, legacyCopies, MAX_FILE_BYTES, restorePlan, type Entry } from "@/lib/drawing-backup"

const periodLabels: Record<string, string> = { m: "dk", h: "saat", d: "gün", wk: "hafta", mo: "ay" }
const selectStyle = "mt-1 block min-h-10 w-full rounded-sm border border-border bg-base px-2 text-foreground"
type Plan = { kind: "reset" | "import" | "copy"; entries: Entry[] }

export function TerminalSettings({ owner, refresh }: { owner: string; refresh: () => void }) {
  const [prefs, setPrefs] = useState(DEFAULTS)
  const [entries, setEntries] = useState<Entry[]>([])
  const [skipped, setSkipped] = useState(0)
  const [group, setGroup] = useState("")
  const [plan, setPlan] = useState<Plan | null>(null)
  const [notice, setNotice] = useState("")
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const read = () => {
      setPrefs(readTerminalPreferences())
      try {
        const inventory = drawingInventory(window.localStorage, owner)
        setEntries(inventory.entries)
        setSkipped(inventory.skipped)
      } catch { setNotice("Tarayıcı depolaması okunamadı.") }
    }
    read()
    window.addEventListener("storage", read)
    window.addEventListener("focus", read)
    return () => {
      window.removeEventListener("storage", read)
      window.removeEventListener("focus", read)
    }
  }, [owner, revision])

  function update(patch: Partial<TerminalPreferences>) {
    try {
      setPrefs(saveTerminalPreferences({ ...readTerminalPreferences(), ...patch }))
      refresh()
      setNotice("Tercihiniz bu tarayıcıya kaydedildi.")
    } catch { setNotice("Tercih kaydedilemedi.") }
  }

  async function preview(file: File) {
    try {
      if (file.size > MAX_FILE_BYTES) throw Error()
      const entries = restorePlan(JSON.parse(await file.text()), owner)
      setPlan({ kind: "import", entries })
    } catch { setNotice("Geçersiz yedek, farklı hesap veya 24 MB üzeri dosya. Hiçbir çizim değişmedi.") }
  }

  function copy() {
    try {
      const entries = legacyCopies(window.localStorage, selected, owner)
      if (entries.length) setPlan({ kind: "copy", entries })
      else setNotice("Hesabınızda karşılığı olmayan eski çizim bulunamadı.")
    } catch { setNotice("Tarayıcı kayıtlarına erişilemedi.") }
  }

  function confirm() {
    if (!plan) return
    try {
      if (plan.kind === "copy" && plan.entries.some(e => window.localStorage.getItem(e.key) !== null)) throw Error()
      applyDrawingPlan(window.localStorage, plan.entries, owner, plan.kind === "reset")
      setNotice("Çizim kayıtları güncellendi. Açık grafik sekmelerini yenileyin.")
      setGroup("")
      refresh()
    } catch { setNotice("İşlem tamamlanamadı. Açık grafikleri ve boş depolama alanını kontrol edin.") }
    setRevision(r => r + 1)
    setPlan(null)
  }

  const selected = entries.filter(entry => !group || entry.group === group)
  const periods = [...BIST_ALLOWED_TIMEFRAMES]
  if (prefs.market === "Kripto") periods.push("1m", "5m", "8h", "12h")
  const summary = (rows: Entry[]) => rows.reduce((n, row) => n + row.count, 0).toLocaleString("tr-TR") + " çizim · " +
    rows.reduce((n, row) => n + row.size, 0).toLocaleString("tr-TR") + " karakter"

  return <section className="space-y-4 border border-border bg-surface p-4 text-xs">
    <h2 className="text-sm font-semibold">Terminal tercihleri</h2>
    <div className="grid gap-3 sm:grid-cols-3">
      <label>Varsayılan piyasa<select className={selectStyle} value={prefs.market} onChange={e => update({ market: e.target.value === "Kripto" ? "Kripto" : "BIST" })}>
        <option>BIST</option><option>Kripto</option>
      </select></label>
      <label>Varsayılan grafik periyodu<select className={selectStyle} value={prefs.timeframe} onChange={e => update({ timeframe: e.target.value })}>
        {periods.map(value => <option key={value} value={value}>{value.replace(/[a-z]+$/, unit => " " + periodLabels[unit])}</option>)}
      </select></label>
      <label>Tablo yoğunluğu<select className={selectStyle} value={prefs.density} onChange={e => update({ density: e.target.value === "compact" ? "compact" : "standard" })}>
        <option value="standard">Standart</option><option value="compact">Kompakt</option>
      </select></label>
    </div>
    <h3 className="border-t border-border pt-3 font-semibold">Bu tarayıcıdaki çizimler · {summary(entries)}</h3>
    <p className="text-muted-foreground">Tercihleri dışa aktardığınızda çizimler de JSON dosyasına eklenir. İçe aktarma yalnızca çizimleri değiştirir.</p>
    {skipped > 0 && <p className="text-warning">{skipped} bozuk kayıt korunuyor ve yedeğe alınmıyor.</p>}
    <label className="block">Sembol<select className={selectStyle} value={group} onChange={e => setGroup(e.target.value)}>
      <option value="">Tüm semboller</option>
      {[...new Set(entries.map(e => e.group))].sort().map(g => <option key={g}>{g}</option>)}
    </select></label>
    {group && <p>{summary(selected)}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <label>Çizim yedeğini aç <input className="max-w-full file:rounded-sm file:border file:border-border file:px-3 file:py-2" type="file" accept=".json,application/json"
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void preview(file) }} /></label>
      {selected.some(e => e.legacy) && <Button variant="outline" onClick={copy}>Eski çizimleri hesabıma kopyala</Button>}
      <Button variant="outline" disabled={!selected.length} onClick={() => setPlan({ kind: "reset", entries: selected })}>
        {group || "Tüm"} çizimleri sıfırla
      </Button>
    </div>
    {notice && <p role="status" className="text-warning">{notice}</p>}
    <ActionDialog open={!!plan} title={plan?.kind === "reset" ? "Çizimleri sil" : "Çizimleri yükle"}
      description={plan ? [summary(plan.entries), [...new Set(plan.entries.map(e => e.group))].join(", ").slice(0, 200),
        plan.kind === "reset" ? "Seçim kapsamındaki eski ve kişisel çizimler silinecek." : plan.kind === "copy" ?
          "Yalnızca boş grafiklere kopyalanır. Eski kayıtlar korunur." : "Dosyadaki aynı sembol ve periyot kayıtları mevcut çizimlerin yerini alacak."].join(" · ") : undefined}
      variant={plan?.kind === "reset" ? "danger" : undefined} confirmLabel={plan?.kind === "reset" ? "Sil" : "Yükle"}
      onCancel={() => setPlan(null)} onConfirm={confirm} />
  </section>
}
