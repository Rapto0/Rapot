"use client"

import { useContext, useEffect, useId, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { Search } from "lucide-react"
import { fetchBistSymbols, fetchCryptoSymbols } from "@/lib/api/client"
import { BinanceTickerContext } from "@/lib/hooks/use-binance-ticker"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"

export function useCatalog(query: string, enabled: boolean) {
  const { allowed, sessionKey } = usePrivateMarket()
  const options = { enabled: allowed && enabled, staleTime: 300_000, retry: false }
  const bist = useQuery({ ...options, queryKey: ["catalog", sessionKey, "BIST"], queryFn: ({ signal }) => fetchBistSymbols(signal) })
  const crypto = useQuery({ ...options, queryKey: ["catalog", sessionKey, "Kripto"], queryFn: ({ signal }) => fetchCryptoSymbols(signal) })
  const prefix = query.trim().toUpperCase()
  const find = (symbols: string[] = [], market: "BIST" | "Kripto") => symbols
    .filter(symbol => symbol.startsWith(prefix)).slice(0, 8).map(symbol => ({ symbol, market }))
  const matches = allowed && enabled && prefix ? [...find(bist.data?.symbols, "BIST"), ...find(crypto.data?.symbols, "Kripto")]
    .sort((a,b) => Number(b.symbol === prefix) - Number(a.symbol === prefix) ||
      Number(b.symbol === prefix + "USDT") - Number(a.symbol === prefix + "USDT")).slice(0, 8) : []
  return { matches, pending: bist.isFetching || crypto.isFetching, error: bist.isError || crypto.isError }
}

export function QuickSearch() {
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const router = useRouter()
  const { allowed } = usePrivateMarket()
  const [query, change] = useState("")
  const [open, setOpen] = useState(false)
  const [active, select] = useState(0)
  const { matches, pending, error } = useCatalog(query, open)
  const index = Math.min(active, matches.length - 1)

  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented ||
          !(e.target instanceof Element) || e.target.closest("input,select,textarea,[contenteditable]") ||
          document.querySelector("dialog[open], [aria-modal=true]") || !input.current?.offsetWidth) return
      e.preventDefault()
      input.current.focus()
    }
    document.addEventListener("keydown", focus)
    return () => document.removeEventListener("keydown", focus)
  }, [])

  function choose(item: (typeof matches)[number]) {
    input.current?.blur()
    change("")
    select(0)
    router.push(`/chart?symbol=${encodeURIComponent(item.symbol)}&market=${item.market}`)
  }

  if (!allowed) return null
  return <div className="relative w-44 min-w-28 shrink">
    <Search className="pointer-events-none absolute left-2 top-2 size-3 text-muted-foreground" aria-hidden />
    <input ref={input} role="combobox" aria-label="Hızlı sembol ara" aria-keyshortcuts="/" autoComplete="off"
      aria-autocomplete="list" aria-expanded={open && !!query.trim()} aria-controls={id}
      aria-activedescendant={index >= 0 ? id + index : undefined}
      className="h-7 w-full rounded-sm border border-border bg-base pl-7 pr-2 text-xs" value={query} placeholder="Sembol ara  /"
      onChange={e => { change(e.target.value); select(0); setOpen(true) }}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onKeyDown={e => {
        if (e.key === "Escape") { change(""); input.current?.blur() }
        if (!matches.length) return
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault()
          select((index + (e.key === "ArrowUp" ? -1 : 1) + matches.length) % matches.length)
        }
        if (e.key === "Enter") { e.preventDefault(); choose(matches[index]) }
      }} />
    {open && query.trim() && <div id={id} role="listbox" aria-label="Semboller" className="absolute top-8 left-0 w-56 rounded-sm border border-border bg-surface p-1 text-xs shadow-xl">
      {matches.map((item, i) => <button key={item.market + item.symbol} id={id + i} role="option" aria-selected={i === index} tabIndex={-1}
        className="flex w-full justify-between gap-2 px-2 py-2 hover:bg-raised aria-selected:bg-blue-500/20"
        onMouseDown={e => e.preventDefault()} onClick={() => choose(item)}>
        <strong>{item.symbol}</strong><span className="text-muted-foreground">{item.market}</span>
      </button>)}
      {!matches.length && <p className="p-2">{pending ? "Aranıyor…" : error ? "Katalog alınamadı." : "Eşleşme yok."}</p>}
    </div>}
  </div>
}

export function AlarmCount({ onAlarms }: { onAlarms: boolean }) {
  const feed = useContext(BinanceTickerContext)
  const { allowed, sessionKey } = usePrivateMarket()
  const [total, setTotal] = useState(0)
  useEffect(() => {
    setTotal(0)
    if (!feed || !allowed || onAlarms) return
    const seen = new Set<number>()
    return feed.watchAlarms(({ id }) => {
      if (seen.has(id)) return
      seen.add(id)
      if (seen.size > 256) seen.delete(seen.values().next().value!)
      setTotal(n => n + 1)
    }, () => {})
  }, [feed, allowed, sessionKey, onAlarms])
  return total && allowed && !onAlarms ? <span role="status" title="Okunmamış canlı tetik" className="rounded-full bg-brand px-1.5 text-[11px] text-white">{total > 99 ? "99+" : total}</span> : null
}
