"use client"

import { useContext, useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useToast } from "@/components/ui/toast"
import { advancedAlarmEventKey, alarmChartHref, type AdvancedAlarmEventFeed } from "@/lib/advanced-alarm-events"
import { enableAlarmSoundOnInteraction, playAlarmSound } from "@/lib/alarm-sound"
import { BinanceTickerContext } from "@/lib/hooks/use-binance-ticker"
import { useSession } from "@/lib/hooks/use-session"

export function AlarmLiveNotifications() {
    const feed = useContext(BinanceTickerContext)
    const client = useQueryClient()
    const { addToast } = useToast()
    const session = useSession()
    const allowed = session?.user.is_admin && !session.user.disabled
    const username = session?.user.username
    const expiresAt = session?.expiresAt

    useEffect(() => {
        if (!feed || !allowed || !username) return
        const queryKey = advancedAlarmEventKey(username, expiresAt)
        const filter = { queryKey, exact: true } as const
        const options = { cancelRefetch: false } as const
        const releaseSound = enableAlarmSoundOnInteraction()
        const displayed = new Set<number>()
        let timer: number | undefined
        let stopped = false
        let highestId = 0
        let reload = false

        function queue(full: boolean, id = 0) {
            if (stopped) return
            highestId = Math.max(highestId, id)
            reload ||= full
            if (timer !== undefined) return
            timer = window.setTimeout(() => void refresh(), 180)
        }

        async function refresh() {
            timer = undefined
            const wasFetching = client.getQueryState(queryKey)?.fetchStatus === "fetching"
            const through = highestId
            const full = reload
            highestId = 0
            reload = false
            if (full) await client.invalidateQueries(filter, options)
            else await client.refetchQueries({ ...filter, type: "active" }, options)
            // A request already in flight might have started before this event was committed.
            const current = client.getQueryData<AdvancedAlarmEventFeed>(queryKey)
            if (wasFetching && current && current.nextAfterId < through) queue(false, through)
        }

        const release = feed.watchAlarms(notice => {
            queue(notice.refresh_history, notice.id)
            if (displayed.has(notice.id)) return
            displayed.add(notice.id)
            if (displayed.size > 256) displayed.delete(displayed.values().next().value!)
            addToast({ type: "info", title: "Alarm tetiklendi", message: notice.rule_name, data: { symbol: notice.symbol },
                link: { label: "Grafiği aç", href: alarmChartHref(notice.symbol, notice.market, notice.timeframe)! }, duration: 8000 })
            playAlarmSound()
        }, () => queue(true))

        return () => {
            stopped = true
            window.clearTimeout(timer)
            release()
            releaseSound()
        }
    }, [feed, client, addToast, allowed, username, expiresAt])
    return null
}
