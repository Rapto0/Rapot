"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Badge } from "@/components/ui/badge"
import { fetchServerWatchlists } from "@/lib/api/advanced-alarms-api"
import { useAlarmRuntimeHealth } from "@/lib/hooks/use-health"
import { useSession } from "@/lib/hooks/use-session"
import { serverWatchlistHref } from "@/lib/server-watchlists"

export function AlarmWorkspace() {
    const session = useSession()
    const allowed = Boolean(session?.user.is_admin && !session.user.disabled)
    const lists = useQuery({
        queryKey: ["advanced-alarm-watchlists", session?.user.username, session?.expiresAt],
        queryFn: ({ signal }) => fetchServerWatchlists(signal),
        enabled: allowed,
        staleTime: 30_000,
        refetchInterval: 30_000,
        refetchIntervalInBackground: false,
        retry: false,
    })
    const runtime = useAlarmRuntimeHealth()
    const watchlists = allowed ? lists.data?.watchlists ?? [] : []
    const totalSymbols = watchlists.reduce((sum, list) => sum + list.symbols.length, 0)

    return (
        <section className="terminal-panel space-y-4 rounded-sm p-4" aria-labelledby="alarm-workspace-heading">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 id="alarm-workspace-heading" className="text-base font-semibold tracking-[-0.01em] text-foreground">
                            İzleme listelerim ve alarmlarım
                        </h2>
                        {allowed && (
                            <Badge variant="brand">
                                {watchlists.length} liste · {totalSymbols} sembol
                            </Badge>
                        )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                        Sembollerinizi gruplayın; fiyat ve gösterge koşullarınızı 7/24 sunucu motorunda takip edin.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link
                        href="/alarms?manage=watchlists#watchlists"
                        className="inline-flex min-h-10 items-center rounded-sm border border-border bg-base/80 px-3 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-raised"
                    >
                        Liste oluştur / yönet
                    </Link>
                    <Link
                        href="/alarms"
                        className="inline-flex min-h-10 items-center rounded-sm border border-brand/50 bg-brand/15 px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-brand/25"
                    >
                        Alarm merkezi
                    </Link>
                </div>
            </div>

            {!allowed ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-base/70 px-3.5 py-2.5 text-sm text-muted-foreground">
                    <span>
                        Listelerinizi ve alarm durumunu görmek için{" "}
                        <Link className="font-medium text-brand underline underline-offset-4" href="/login?next=%2F">
                            yönetici girişi yapın
                        </Link>
                        .
                    </span>
                </div>
            ) : (
                <>
                    <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-base px-2.5 py-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-profit" />
                            <span>Alarm motoru: {runtime.label}</span>
                        </span>
                    </div>

                    {lists.isError && (
                        <div role="alert" className="rounded-sm border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
                            Listeler yenilenemedi. Önceki sonuçlar gösteriliyor.{" "}
                            <button className="font-medium underline underline-offset-4" onClick={() => void lists.refetch()}>
                                Yeniden dene
                            </button>
                        </div>
                    )}

                    {lists.isLoading ? (
                        <p className="text-sm text-muted-foreground">Listeler yükleniyor…</p>
                    ) : !watchlists.length && !lists.isError ? (
                        <p className="text-sm text-muted-foreground">
                            Henüz bir sunucu listeniz yok. İlk listenizi oluşturup ardından koşullarınızı ekleyebilirsiniz.
                        </p>
                    ) : null}

                    {watchlists.length > 0 && (
                        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {watchlists.slice(0, 6).map((list) => (
                                <article
                                    key={list.id}
                                    className="min-w-0 space-y-2.5 rounded-sm border border-border bg-base/80 p-3.5 transition-colors hover:border-border-strong"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <h3 className="break-words text-sm font-semibold text-foreground">{list.name}</h3>
                                        <span className="mono-numbers shrink-0 rounded-sm border border-border bg-surface px-2 py-0.5 text-[11px] text-muted-foreground">
                                            {list.symbols.length} sembol
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-2 pt-1 text-xs">
                                        <Link
                                            className="inline-flex min-h-9 items-center rounded-sm border border-border bg-surface px-2.5 font-medium text-foreground transition-colors hover:border-brand/50 hover:bg-raised"
                                            href={serverWatchlistHref(list.id, "chart")}
                                        >
                                            Grafikte aç
                                        </Link>
                                        <Link
                                            className="inline-flex min-h-9 items-center rounded-sm border border-brand/40 bg-brand/10 px-2.5 font-medium text-foreground transition-colors hover:bg-brand/20"
                                            href={serverWatchlistHref(list.id)}
                                        >
                                            Alarm ekle
                                        </Link>
                                        <Link
                                            className="inline-flex min-h-9 items-center rounded-sm border border-border px-2.5 text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
                                            href={serverWatchlistHref(list.id, "detail")}
                                        >
                                            Liste alarmları
                                        </Link>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}

                    {watchlists.length > 6 && (
                        <Link
                            href="/alarms?manage=watchlists#watchlists"
                            className="inline-flex min-h-10 items-center text-sm font-medium text-brand underline underline-offset-4"
                        >
                            Tüm {watchlists.length} listeyi yönet
                        </Link>
                    )}
                </>
            )}
        </section>
    )
}
