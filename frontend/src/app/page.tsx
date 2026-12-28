"use client"

import { useEffect, useState, type ComponentType } from "react"
import Link from "next/link"
import {
  CalendarDays,
  LineChart,
  Activity,
  Compass,
  Bell,
  Brain,
  Briefcase,
  HeartPulse,
  ArrowUpRight,
  Clock,
  Radio,
} from "lucide-react"
import { SymbolSearch } from "@/components/dashboard/symbol-search"
import { MarketCategoryPanel } from "@/components/dashboard/market-category"
import { useBinanceTickerFeed } from "@/lib/hooks/use-binance-ticker"
import { useMarketSnapshot } from "@/lib/hooks/use-market-snapshot"
import { describeMarketRequest, describeTickerFeed, MARKET_REFRESH_MS } from "@/lib/market-feed"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"
import { AlarmWorkspace } from "@/components/dashboard/alarm-workspace"
import { MarketDataStatus } from "@/components/market-data-status"

type MarketFeedSource = "binance" | "indices"

interface MarketInstrument {
  id: string
  label: string
  source: MarketFeedSource
  feedSymbol: string
  chartHref?: string
}

interface MarketCategory {
  id: string
  label: string
  description: string
  items: MarketInstrument[]
}

const LIVE_MARKET_CATEGORIES: MarketCategory[] = [
  {
    id: "crypto",
    label: "Kripto",
    description: "Canlı Binance akışı",
    items: [
      { id: "BTCUSDT", label: "BTCUSDT", source: "binance", feedSymbol: "BTCUSDT", chartHref: "/chart?symbol=BTCUSDT&market=Kripto" },
      { id: "ETHUSDT", label: "ETHUSDT", source: "binance", feedSymbol: "ETHUSDT", chartHref: "/chart?symbol=ETHUSDT&market=Kripto" },
      { id: "BNBUSDT", label: "BNBUSDT", source: "binance", feedSymbol: "BNBUSDT", chartHref: "/chart?symbol=BNBUSDT&market=Kripto" },
      { id: "SOLUSDT", label: "SOLUSDT", source: "binance", feedSymbol: "SOLUSDT", chartHref: "/chart?symbol=SOLUSDT&market=Kripto" },
    ],
  },
  {
    id: "bist",
    label: "BIST",
    description: "Türkiye endeks ve hisseleri",
    items: [
      { id: "XU100", label: "XU100", source: "indices", feedSymbol: "XU100.IS" },
      { id: "ASELS", label: "ASELS", source: "indices", feedSymbol: "ASELS.IS", chartHref: "/chart?symbol=ASELS&market=BIST" },
      { id: "TUPRS", label: "TUPRS", source: "indices", feedSymbol: "TUPRS.IS", chartHref: "/chart?symbol=TUPRS&market=BIST" },
      { id: "THYAO", label: "THYAO", source: "indices", feedSymbol: "THYAO.IS", chartHref: "/chart?symbol=THYAO&market=BIST" },
    ],
  },
  {
    id: "us-market",
    label: "ABD Piyasaları",
    description: "ABD endeks, hisse ve volatilite",
    items: [
      { id: "NASDAQ100", label: "NASDAQ 100", source: "indices", feedSymbol: "^NDX" },
      { id: "SP500", label: "S&P 500", source: "indices", feedSymbol: "^GSPC" },
      { id: "NVDA", label: "NVDA", source: "indices", feedSymbol: "NVDA" },
      { id: "AAPL", label: "Apple (AAPL)", source: "indices", feedSymbol: "AAPL" },
      { id: "TSLA", label: "TSLA", source: "indices", feedSymbol: "TSLA" },
      { id: "GOOGL", label: "GOOGL", source: "indices", feedSymbol: "GOOGL" },
      { id: "VIX", label: "VIX Korku Endeksi", source: "indices", feedSymbol: "^VIX" },
    ],
  },
  {
    id: "commodities-fx",
    label: "Emtia ve Döviz",
    description: "Emtia, DXY ve USD/TRY özeti",
    items: [
      { id: "XAUUSD", label: "XAUUSD", source: "indices", feedSymbol: "XAUUSD=X" },
      { id: "XAGUSD", label: "XAGUSD", source: "indices", feedSymbol: "XAGUSD=X" },
      { id: "OIL", label: "WTI referans", source: "indices", feedSymbol: "WTI" },
      { id: "DXY", label: "DXY", source: "indices", feedSymbol: "DX-Y.NYB" },
      { id: "USDTRY", label: "Dolar/TL", source: "indices", feedSymbol: "TRY=X" },
    ],
  },
]

const BINANCE_SYMBOLS = LIVE_MARKET_CATEGORIES.flatMap((category) =>
  category.items.filter((item) => item.source === "binance").map((item) => item.feedSymbol)
)

const INDEX_SYMBOLS = LIVE_MARKET_CATEGORIES.flatMap((category) =>
  category.items.filter((item) => item.source === "indices").map((item) => item.feedSymbol)
)

export default function LandingPage() {
  const { allowed, sessionKey } = usePrivateMarket()
  const [delayedQuotesEnabled, setDelayedQuotesEnabled] = useState(false)
  const modeKey = "rapot.dashboard.mode." + sessionKey
  useEffect(() => {
    try { setDelayedQuotesEnabled(allowed && sessionStorage.getItem(modeKey) === "legacy") }
    catch { setDelayedQuotesEnabled(false) }
  }, [allowed, modeKey])
  function changeMode(enabled: boolean) {
    setDelayedQuotesEnabled(enabled)
    try { sessionStorage.setItem(modeKey, enabled ? "legacy" : "default") } catch { /* Session storage unavailable. */ }
  }
  const market = useMarketSnapshot(
    INDEX_SYMBOLS,
    delayedQuotesEnabled ? 60_000 : MARKET_REFRESH_MS,
    { source: delayedQuotesEnabled ? "legacy" : "default" }
  )
  const crypto = useBinanceTickerFeed(BINANCE_SYMBOLS, { paused: !allowed })
  const [clock, setClock] = useState({ now: 0, startedAt: 0 })

  useEffect(() => {
    const startedAt = Date.now()
    const tick = () => setClock({ now: Date.now(), startedAt })
    tick()
    const timer = setInterval(tick, 5_000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [])

  const categorizedMarketRows = LIVE_MARKET_CATEGORIES.map((category) => {
    const streaming = category.id === "crypto"
    const rows = category.items.map((item) => {
      const live = streaming ? crypto.prices[item.feedSymbol] : undefined
      const snapshot = streaming ? undefined : market.data?.[item.feedSymbol.toUpperCase()]
      return {
        ...snapshot,
        source: streaming ? "Binance · USDT" : snapshot?.source,
        key: item.id,
        label: item.label,
        chartHref: item.chartHref,
        value: live?.price ?? snapshot?.value,
        change: live?.change ?? snapshot?.change,
        high: live?.high24h ?? snapshot?.high,
        low: live?.low24h ?? snapshot?.low,
        live: streaming ? crypto.liveBySymbol?.[item.feedSymbol] === true : undefined,
        provider_time: streaming && crypto.sourceTimeBySymbol?.[item.feedSymbol]
          ? new Date(crypto.sourceTimeBySymbol[item.feedSymbol]).toISOString()
          : snapshot?.provider_time,
        receivedAt: streaming ? crypto.receivedAtBySymbol[item.feedSymbol] : market.dataUpdatedAt,
      }
    })
    const notice = streaming ? describeTickerFeed({
      status: crypto.status,
      receivedAt: rows.map((row) => row.receivedAt),
      liveCount: rows.filter((row) => row.live).length,
      now: clock.now,
      startedAt: clock.startedAt,
      total: rows.length,
    }) : describeMarketRequest({
      receivedAt: market.dataUpdatedAt,
      now: clock.now,
      available: rows.filter((row) => row.value !== undefined).length,
      total: rows.length,
      carried: !!market.data && !market.dataUpdatedAt,
      isError: market.isError,
      isFetching: market.isFetching,
      isPaused: market.fetchStatus === "paused",
    })
    return { ...category, rows, notice, streaming }
  })

  return (
    <div className="mx-auto flex min-h-[calc(100vh-40px)] w-full max-w-[1680px] flex-col gap-4 p-4 md:p-5">
      <section className="terminal-panel rounded-sm p-3 md:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="label-uppercase text-brand">Rapot Terminal</span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-cyan-300">
                <Radio aria-hidden="true" className="h-3 w-3" />
                Binance Spot 7/24
              </span>
              {delayedQuotesEnabled && (
                <span className="inline-flex items-center gap-1.5 rounded-sm border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-300">
                  <Clock aria-hidden="true" className="h-3 w-3" />
                  Gecikmeli günlük veri etkin
                </span>
              )}
            </div>
            <h1 className="max-w-3xl text-xl font-semibold tracking-[-0.025em] text-foreground md:text-2xl">
              Piyasalara genel bakış
            </h1>
            <p className="text-xs text-muted-foreground">BIST ve kripto sembollerini seçerek grafiğe geçin.</p>
          </div>

          <div className="w-full min-w-0 max-w-xl">
            <SymbolSearch />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
            <span className="font-medium text-foreground">Endeks ve BIST özeti:</span>
            {delayedQuotesEnabled ? (
              <span className="text-amber-300">
                Gecikmeli günlük veri (yfinance) açık — canlı işlem akışı değildir.
              </span>
            ) : (
              <span>
                BIST için gecikmeli fiyat veya kayıtlı son kapanış gösterilir.
              </span>
            )}
          </div>
          {allowed && (
            <button
              type="button"
              aria-pressed={delayedQuotesEnabled}
              onClick={() => changeMode(!delayedQuotesEnabled)}
              className={
                delayedQuotesEnabled
                  ? "inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-amber-500/45 bg-amber-500/15 px-3 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
                  : "inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-border bg-base px-3 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-raised"
              }
            >
              <Clock aria-hidden="true" className="h-3.5 w-3.5" />
              {delayedQuotesEnabled ? "Gecikmeli günlük veriyi kapat" : "Gecikmeli günlük veriyi aç"}
            </button>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {categorizedMarketRows.map((category) => (
          <MarketCategoryPanel
            key={category.id}
            {...category}
            now={clock.now}
            receivedAt={market.dataUpdatedAt}
            delayedMode={delayedQuotesEnabled && !category.streaming}
            onEnableDelayed={allowed && !category.streaming ? () => changeMode(true) : undefined}
            onRefresh={() => {
              if (allowed) {
                if (category.streaming) crypto.reconnect()
                else void market.refetch({ cancelRefetch: false })
              }
            }}
            refreshing={category.streaming ? crypto.status === "connecting" : market.isFetching}
          />
        ))}
      </section>
      <AlarmWorkspace />
      <MarketDataStatus />

      <section aria-labelledby="quick-links-heading" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 id="quick-links-heading" className="label-uppercase">Çalışma Alanları ve Modüller</h2>
          <span className="text-[11px] text-muted-foreground">8 entegre terminal modülü</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <QuickLinkCard
            href="/chart"
            category="Piyasa"
            title="Gelişmiş Grafik"
            description="Çoklu indikatör, çizim araçları ve COMBO/HUNTER katmanları"
            icon={LineChart}
          />
          <QuickLinkCard
            href="/scanner"
            category="Piyasa"
            title="Hisse ve Kripto Takipçisi"
            description="16 periyotlu çoklu RSI matrisi, filtreler ve CSV dışa aktarma"
            icon={Activity}
          />
          <QuickLinkCard
            href="/alarms"
            category="Operasyon"
            title="Alarmlarım"
            description="Sunucu tabanlı fiyat, gösterge ve izleme listesi kuralları"
            icon={Bell}
          />
          <QuickLinkCard
            href="/trades"
            category="Operasyon"
            title="İşlem Geçmişi"
            description="Açık pozisyonlar, gerçekleşmiş PnL ve kazanma oranı analizi"
            icon={Briefcase}
          />
          <QuickLinkCard
            href="/ai"
            category="Analiz"
            title="AI"
            description="Manuel strateji yorumlayıcı, güven skoru ve analiz arşivi"
            icon={Brain}
          />
          <QuickLinkCard
            href="/research"
            category="Analiz"
            title="Araştırma Merkezi"
            description="Kayıtlı nicel araştırma çalışmaları ve parametre kayıtları"
            icon={Compass}
          />
          <QuickLinkCard
            href="/calendar"
            category="Sistem"
            title="Ekonomik Takvim"
            description="Borsa seans saatleri, mum kapanış sayaçları ve makro takvim"
            icon={CalendarDays}
          />
          <QuickLinkCard
            href="/health"
            category="Sistem"
            title="Sistem Sağlığı"
            description="API, SQLite, gerçek zamanlı soket ve sunucu günlük telemetrisi"
            icon={HeartPulse}
          />
        </div>
      </section>

      <section className="rounded-sm border border-border bg-surface p-4 text-xs leading-relaxed text-muted-foreground">
        <h2 className="label-uppercase mb-1.5">Verileri okurken</h2>
        <p>
          Süreler, tarayıcının son mesajı veya yanıtı aldığı zamanı gösterir; borsadaki işlem zamanı değildir.
          Kripto fiyatları Binance USDT akışından alınır. BIST canlı veri kaynağı yapılandırılmadı;
          gecikmeli günlük veri modu açıldığında endeks ve pay özetleri yalnızca referans amaçlı gecikmeli kaynaktan gösterilir.
          Akış veya yenileme kesilirse son alınan fiyatlar uyarıyla birlikte korunur.
        </p>
      </section>
    </div>
  )
}

function QuickLinkCard({
  href,
  category,
  title,
  description,
  icon: Icon,
}: {
  href: string
  category: string
  title: string
  description: string
  icon: ComponentType<{ className?: string }>
}) {
  return (
    <Link
      href={href}
      className="terminal-card-interactive group flex flex-col justify-between rounded-sm p-4"
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-sm border border-border bg-base text-muted-foreground transition-colors group-hover:border-brand/40 group-hover:text-brand">
            <Icon className="h-4 w-4" />
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground group-hover:text-foreground">
            {category}
            <ArrowUpRight aria-hidden="true" className="h-3 w-3 opacity-60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100" />
          </span>
        </div>
        <h3 className="mb-1 text-sm font-semibold text-foreground">{title}</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
    </Link>
  )
}
