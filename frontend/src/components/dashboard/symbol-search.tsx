"use client"

import { useCatalog } from "@/components/layout/quick-search"
import { readTerminalPreferences } from "@/lib/terminal-preferences"
import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const QUICK_SYMBOLS: Record<"BIST" | "Kripto", readonly string[]> = {
  BIST: ["THYAO", "ASELS", "GARAN", "TUPRS", "AKBNK"],
  Kripto: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"],
}

export function SymbolSearch() {
  const router = useRouter()
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [market, setMarket] = useState<"BIST" | "Kripto">("BIST")
  const [query, setQuery] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const { matches } = useCatalog(query, focused)
  useEffect(() => { setMarket(readTerminalPreferences().market) }, [])
  const example = market === "BIST" ? "THYAO" : "BTCUSDT"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const symbol = query.trim().toUpperCase()
    if (!symbol || !/^[A-Z0-9]{1,32}$/.test(symbol)) {
      setError(!symbol
        ? `Bir sembol yazın. Örneğin ${example}.`
        : "Sembol 1–32 harf (A–Z) veya rakam (0–9) içermelidir; boşluk ve noktalama kullanmayın.")
      inputRef.current?.focus()
      return
    }
    setError(null)
    router.push(`/chart?symbol=${encodeURIComponent(symbol)}&market=${market}`)
  }

  return (
    <form role="search" aria-label="Grafik için sembol ara" onSubmit={handleSubmit} noValidate className="w-full min-w-0 space-y-2.5">
      <div className="grid gap-2.5 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-market`} className="label-uppercase block">Piyasa</label>
          <select
            id={`${id}-market`}
            name="market"
            value={market}
            onChange={(event) => {
              setMarket(event.target.value === "Kripto" ? "Kripto" : "BIST")
              setError(null)
            }}
            className="h-[44px] w-full rounded-sm border border-input bg-base px-3 text-sm font-medium text-foreground transition-colors focus-visible:border-brand focus-visible:outline-none"
          >
            <option value="BIST">BIST</option>
            <option value="Kripto">Kripto</option>
          </select>
        </div>
        <div className="min-w-0 space-y-1.5">
          <label htmlFor={`${id}-symbol`} className="label-uppercase block">Sembol</label>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={inputRef}
              id={`${id}-symbol`}
              name="symbol"
              type="search"
              value={query}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onChange={(event) => {
                setQuery(event.target.value)
                setError(null)
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="h-[44px] bg-base pl-9 font-mono uppercase focus-visible:border-brand"
              style={{ fontSize: 16 }}
              placeholder={`Örn. ${example}`}
            />
            {matches.length > 0 && <div className="absolute inset-x-0 top-full z-30 rounded-sm border border-border bg-surface p-1 shadow-xl">
              {matches.map(item => <button key={item.market + item.symbol} type="button"
                onMouseDown={event => event.preventDefault()} className="flex w-full justify-between gap-2 px-2 py-2 text-xs hover:bg-raised"
                onClick={() => router.push(`/chart?symbol=${encodeURIComponent(item.symbol)}&market=${item.market}`)}>
                <strong>{item.symbol}</strong><span className="text-muted-foreground">{item.market}</span>
              </button>)}
            </div>}
          </div>
        </div>
        <Button type="submit" variant="brand" className="h-[44px] w-full px-5 sm:w-auto">
          Grafiği aç
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {market === "BIST" ? "BIST sembolü" : "Kripto işlem çifti"} yazın. Örnek: {example}.
        </p>
        <div className="flex flex-wrap items-center gap-1" aria-label="Hızlı sembol seçimi">
          {QUICK_SYMBOLS[market].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setError(null)
                setQuery(preset)
                router.push(`/chart?symbol=${encodeURIComponent(preset)}&market=${market}`)
              }}
              className="mono-numbers rounded-sm border border-border bg-base/80 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-border-strong hover:bg-raised hover:text-foreground"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-loss">{error}</p>}
    </form>
  )
}
