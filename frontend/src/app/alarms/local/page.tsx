"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { alarmChartHref } from "@/lib/advanced-alarm-events"
import { useLocalAlarms } from "@/lib/hooks/use-local-alarms"
import { readAlarmRuleStorage, updateAlarmRuleStorage, type AlarmRuleChange } from "@/lib/alarm-rule-storage"
import { cn } from "@/lib/utils"
import {
    ALARM_INDICATOR_OPTIONS,
    ALARM_TIMEFRAME_OPTIONS,
    WATCHLIST_STORAGE_KEY,
    WATCHLIST_ALARMS_STORAGE_KEY,
    loadStoredWatchlists,
    type StoredWatchlistModel,
    type WatchlistAlarmRule,
} from "@/lib/watchlist-alarms"
import { Bell, RefreshCw, Trash2 } from "lucide-react"

const RUNTIME_LABELS = {
    checking: "Kontrol ediliyor",
    disabled: "Kontrol kapalı",
    hit: "Tetik bulundu",
    no_hit: "Tetik yok.",
    no_data: "Veri yok; kural değerlendirilemedi.",
    unknown: "Sonuç bilinmiyor; gösterge değerlendirilemedi.",
    error: "Veri alınamadı; kontrol başarısız.",
    partial: "Kısmi kontrol; bazı semboller değerlendirilemedi.",
} as const

const formatThresholdSummary = (rule: WatchlistAlarmRule): string => {
    if (rule.indicator === "rsi") {
        return `DIP<=${rule.thresholds.rsiDipThreshold} / TEPE>=${rule.thresholds.rsiTopThreshold}`
    }
    if (rule.indicator === "wr") {
        return `DIP<=${rule.thresholds.wrDipThreshold} / TEPE>=${rule.thresholds.wrTopThreshold}`
    }
    if (rule.indicator === "combo") {
        return `DIP>=${rule.thresholds.comboDipThreshold} / TEPE>=${rule.thresholds.comboTopThreshold}`
    }
    return `DIP>=${rule.thresholds.hunterDipThreshold} / TEPE>=${rule.thresholds.hunterTopThreshold}`
}

const formatSide = (side: "dip" | "top") => (side === "dip" ? "DIP" : "TEPE")

export default function AlarmsPage() {
    const [watchlists, setWatchlists] = useState<StoredWatchlistModel[]>([])
    const [alarmRules, setAlarmRules] = useState<WatchlistAlarmRule[]>([])
    const [hydrated, setHydrated] = useState(false)
    const [storageError, setStorageError] = useState<string | null>(null)
    const { runtimeByRuleId, isChecking, lastCheckedAt, run: evaluateRules } = useLocalAlarms(alarmRules, watchlists, hydrated)

    const hydrateFromStorage = useCallback(() => {
        setWatchlists(loadStoredWatchlists())
        const result = readAlarmRuleStorage()
        if (result.ok) {
            setAlarmRules(result.rules)
            setStorageError(null)
        } else {
            setStorageError("Yerel alarm kuralları okunamadı. Kayıtlar değiştirilmiyor.")
        }
        setHydrated(true)
    }, [])

    useEffect(() => {
        hydrateFromStorage()
    }, [hydrateFromStorage])

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key === null || event.key === WATCHLIST_STORAGE_KEY || event.key === WATCHLIST_ALARMS_STORAGE_KEY) {
                hydrateFromStorage()
            }
        }
        window.addEventListener("storage", onStorage)
        return () => window.removeEventListener("storage", onStorage)
    }, [hydrateFromStorage])

    const applyRuleChange = useCallback((change: AlarmRuleChange) => {
        const result = updateAlarmRuleStorage(change)
        if (result.ok) {
            setAlarmRules(result.rules)
            setStorageError(null)
        } else {
            setStorageError("Alarm değişikliği kaydedilemedi. Yerel depolamayı kontrol edin; önceki kural korunuyor.")
        }
    }, [])

    const handleToggleRule = useCallback((ruleId: string) => {
        const rule = alarmRules.find((item) => item.id === ruleId)
        if (rule) applyRuleChange({ type: "set-enabled", id: ruleId, enabled: !rule.enabled, updatedAt: new Date().toISOString() })
    }, [alarmRules, applyRuleChange])

    const handleDeleteRule = useCallback((ruleId: string) => {
        applyRuleChange({ type: "remove", id: ruleId })
    }, [applyRuleChange])

    const triggeredTotal = useMemo(() => {
        const results = Object.values(runtimeByRuleId)
        return results.some((runtime) => runtime.checkedSymbols > 0)
            ? results.reduce((sum, runtime) => sum + runtime.triggerHits.length, 0)
            : null
    }, [runtimeByRuleId])

    const enabledRulesCount = useMemo(
        () => alarmRules.filter((rule) => rule.enabled).length,
        [alarmRules]
    )

    return (
        <div className="mx-auto flex h-full min-h-[calc(100vh-40px)] w-full max-w-[1680px] flex-col gap-3.5 p-4 md:p-5">
            <nav aria-label="Alarm modülleri" className="flex flex-wrap items-center gap-1.5 rounded-sm border border-border bg-surface p-1.5">
                <Link href="/alarms" className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-transparent px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:bg-raised hover:text-foreground">
                    <span>Gelişmiş Sunucu Alarmları</span>
                    <span className="rounded-sm border border-border bg-base px-1.5 py-0.5 text-[10px] uppercase">7/24 Motor</span>
                </Link>
                <Link href="/alarms/legacy" className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-transparent px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:bg-raised hover:text-foreground">
                    <span>Günlük / Saatlik COMBO-HUNTER</span>
                    <span className="rounded-sm border border-border bg-base px-1.5 py-0.5 text-[10px] uppercase">Kapanış</span>
                </Link>
                <Link href="/alarms/local" aria-current="page" className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-brand/50 bg-brand/15 px-3 text-xs font-semibold text-foreground">
                    <span>Tarayıcı İçi Yerel Kurallar</span>
                    <span className="rounded-sm border border-border bg-base px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">Yerel</span>
                </Link>
            </nav>

            <section className="terminal-panel rounded-sm p-4 md:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                        <div className="label-uppercase text-brand">Yerel Alarm Merkezi</div>
                        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Eski yerel alarmlar</h1>
                        <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
                            Kurallar yalnız bu tarayıcıda saklanır ve bu sayfa açıkken yaklaşık 60 saniyede bir kontrol edilir. Önceki kontrol bitmeden yenisi başlamaz. Sayfa kapanınca kontroller durur; Telegram bildirimi veya 7/24 arka plan hizmeti değildir.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href="/alarms"
                            className="inline-flex min-h-10 items-center rounded-sm border border-brand/45 bg-brand/12 px-3 text-xs font-semibold text-foreground transition-colors hover:bg-brand/20"
                        >
                            7/24 Sunucu Alarmı Kur
                        </Link>
                        <button
                            onClick={() => void evaluateRules()}
                            disabled={isChecking || !hydrated}
                            className={cn(
                                "inline-flex min-h-10 items-center gap-2 rounded-sm border border-border bg-base px-3.5 py-2 text-xs font-medium transition-colors",
                                isChecking ? "opacity-70" : "hover:border-border-strong hover:bg-raised"
                            )}
                        >
                            <RefreshCw className={cn("h-3.5 w-3.5", isChecking && "animate-spin")} />
                            Şimdi kontrol et
                        </button>
                    </div>
                </div>
            </section>

            {storageError && <div role="alert" className="rounded-sm border border-loss/40 bg-loss/10 p-3 text-xs text-loss">{storageError}</div>}

            <section className="grid grid-cols-2 border border-border bg-surface md:grid-cols-4">
                <div className="relative border-b border-r border-border px-3.5 py-2.5 md:border-b-0">
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#3b82f6]/80" />
                    <div className="label-uppercase">Toplam kural</div>
                    <div className="mono-numbers mt-1 text-lg font-semibold text-foreground">{alarmRules.length}</div>
                </div>
                <div className="relative border-b border-r border-border px-3.5 py-2.5 md:border-b-0">
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-profit/70" />
                    <div className="label-uppercase">Aktif kural</div>
                    <div className="mono-numbers mt-1 text-lg font-semibold text-profit">{enabledRulesCount}</div>
                </div>
                <div className="relative border-r border-border px-3.5 py-2.5">
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-amber-500/80" />
                    <div className="label-uppercase">Bulunan tetik</div>
                    <div className="mono-numbers mt-1 text-lg font-semibold text-foreground">{triggeredTotal ?? "—"}</div>
                </div>
                <div className="relative px-3.5 py-2.5">
                    <div className="label-uppercase">Son kontrol</div>
                    <div className="mono-numbers mt-1.5 text-xs text-muted-foreground">
                        {lastCheckedAt ? new Date(lastCheckedAt).toLocaleString("tr-TR") : "--"}
                    </div>
                </div>
            </section>

            <section className="terminal-panel flex min-h-0 flex-1 flex-col gap-3 rounded-sm p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5 text-xs text-muted-foreground">
                    <span>Bu ekran eski tarayıcı kurallarını gösterir. Yeni 7/24 sunucu kuralları /alarms sayfasından oluşturulur.</span>
                    <span className="mono-numbers text-[11px]">{watchlists.length} yerel izleme listesi</span>
                </div>

                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto">
                    {alarmRules.length === 0 && (
                        <div className="rounded-sm border border-dashed border-border bg-base px-4 py-8 text-center text-sm text-muted-foreground">
                            {storageError ? "Yerel alarm kuralları okunamadı." : "Eski yerel alarm kuralı yok. Yeni kurallar için sunucu alarm merkezini kullanın."}
                        </div>
                    )}

                    {alarmRules.map((rule) => {
                        const runtime = runtimeByRuleId[rule.id]
                        const timeframeLabel =
                            ALARM_TIMEFRAME_OPTIONS.find((item) => item.value === rule.timeframe)?.label || rule.timeframe
                        const indicatorLabel =
                            ALARM_INDICATOR_OPTIONS.find((item) => item.value === rule.indicator)?.label || rule.indicator

                        return (
                            <article key={rule.id} className="rounded-sm border border-border bg-base/80 p-3.5 transition-colors hover:border-border-strong">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Bell className="h-3.5 w-3.5 text-brand" />
                                            <span className="text-sm font-semibold text-foreground">{indicatorLabel}</span>
                                            <span className="rounded-sm border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{timeframeLabel}</span>
                                        </div>
                                        <div className="mt-1 font-mono text-xs text-muted-foreground">
                                            {rule.watchlistName} • {formatThresholdSummary(rule)}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        <button
                                            onClick={() => handleToggleRule(rule.id)}
                                            className={cn(
                                                "inline-flex min-h-9 items-center rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors",
                                                rule.enabled
                                                    ? "border-brand/50 bg-brand/15 text-foreground"
                                                    : "border-border bg-raised text-muted-foreground"
                                            )}
                                        >
                                            {rule.enabled ? "Açık" : "Kapalı"}
                                        </button>
                                        <button
                                            onClick={() => handleDeleteRule(rule.id)}
                                            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-sm border border-border bg-surface p-2 text-muted-foreground transition-colors hover:border-loss/40 hover:bg-loss/10 hover:text-loss"
                                            title="Kuralı sil"
                                            aria-label="Kuralı sil"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    </div>
                                </div>

                                <div className="mt-2 font-mono text-[11px] text-muted-foreground">
                                    Son kontrol: {runtime?.checkedAt ? new Date(runtime.checkedAt).toLocaleString("tr-TR") : "--"} • Kontrol edilen sembol: {runtime?.checkedSymbols ?? "—"}
                                </div>

                                {runtime?.errors && runtime.errors.length > 0 && (
                                    <div className="mt-2 rounded-sm border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                                        {runtime.errors[0]}
                                        {runtime.errors.length > 1 ? ` (+${runtime.errors.length - 1} değerlendirilemeyen sembol)` : ""}
                                    </div>
                                )}

                                {runtime?.state === "partial" && runtime.triggerHits.length > 0 && (
                                    <div className="mt-2 text-[11px] text-amber-300">{RUNTIME_LABELS.partial}</div>
                                )}
                                <div className="mt-2 space-y-1">
                                    {rule.enabled && !isChecking && runtime?.triggerHits && runtime.triggerHits.length > 0 ? (
                                        runtime.triggerHits.map((hit) => (
                                            <div
                                                key={`${rule.id}-${hit.marketType}-${hit.symbol}-${hit.side}`}
                                                className={cn(
                                                    "flex items-center justify-between rounded-sm border px-2.5 py-1.5 text-[11px] font-medium",
                                                    hit.side === "dip"
                                                        ? "border-profit/35 bg-profit/12 text-profit"
                                                        : "border-loss/35 bg-loss/12 text-loss"
                                                )}
                                            >
                                                <Link
                                                    href={alarmChartHref(hit.symbol, hit.marketType, rule.timeframe) ?? "/chart"}
                                                    className="underline-offset-4 hover:underline"
                                                >
                                                    {hit.symbol} ({hit.marketType}) • {formatSide(hit.side)}
                                                </Link>
                                                <span className="mono-numbers">{hit.value !== null ? hit.value.toFixed(2) : "--"}</span>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="text-[11px] text-muted-foreground">{!rule.enabled ? "Kural kapalı" : isChecking ? "Kontrol ediliyor" : runtime ? RUNTIME_LABELS[runtime.state] : "Henüz kontrol edilmedi"}</div>
                                    )}
                                </div>
                            </article>
                        )
                    })}
                </div>
            </section>
        </div>
    )
}
