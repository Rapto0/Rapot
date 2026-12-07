"use client"

import { useSession } from "./use-session"

export function usePrivateMarket() {
    const session = useSession()
    const allowed = Boolean(session?.user.is_admin && !session.user.disabled)
    const sessionKey = session ? `${session.user.username}:${session.expiresAt}` : "guest"
    return { allowed, sessionKey }
}
