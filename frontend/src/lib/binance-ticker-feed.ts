export interface TickerPrice {
    price: number
    change: number | null
    priceChange: number | null
    high24h?: number | null
    low24h?: number | null
    volume24h?: number | null
}

export type BinanceTickerStatus = "connecting" | "connected" | "reconnecting" | "offline" | "paused"

interface TickerRecord {
    price: TickerPrice
    receivedAt: number
    sourceTime: number | null
    latestSourceTime: number | null
    generation: number
}

export interface TickerSnapshot {
    prices: Record<string, TickerPrice>
    receivedAtBySymbol: Record<string, number>
    sourceTimeBySymbol: Record<string, number>
    liveBySymbol: Record<string, boolean>
    status: BinanceTickerStatus
}

export interface KlineTarget { symbol: string; interval: string }

export interface BinanceKline extends KlineTarget {
    time: number
    receivedAt?: number
    open: number
    high: number
    low: number
    close: number
    volume: number
    isClosed: boolean
}

export interface AdvancedAlarmNotice {
    id: number
    symbol: string
    market: "BIST" | "Kripto"
    rule_name: string
    timeframe?: string
    refresh_history: boolean
}

interface Interest {
    symbols: ReadonlySet<string>
    notify: (symbol?: string) => void
    kline?: { target: KlineTarget; receive: (bar: BinanceKline | null) => void }
    alarms?: { receive: (notice: AdvancedAlarmNotice) => void; ready: () => void }
}

type Pending = { id: number } & ({ kind: "ticker"; symbols: string[] } | { kind: "kline"; target: KlineTarget | null } | { kind: "alarms" })
const NO_SYMBOLS = new Set<string>()
const sameTarget = (left: KlineTarget | null, right: KlineTarget | null) =>
    left?.symbol === right?.symbol && left?.interval === right?.interval

const MAX_STREAMS = 1024
const RETAIN_MS = 120_000
const CONTROL_INTERVAL_MS = 400

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value)
}

function numericField(value: unknown): number | null {
    if (typeof value === "string") {
        if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())) return null
        value = Number(value)
    }
    return typeof value === "number" && Number.isFinite(value) ? value : null
}

export function emptyTickerSnapshot(status: BinanceTickerStatus): TickerSnapshot {
    return { prices: {}, receivedAtBySymbol: {}, sourceTimeBySymbol: {}, liveBySymbol: {}, status }
}

export class BinanceTickerFeed {
    constructor(private readonly url: () => string, private readonly ticket: () => string | null | Promise<string | null>) {}

    private authenticated = false
    private readonly interests = new Set<Interest>()
    private readonly quotes = new Map<string, TickerRecord>()
    private desired = new Set<string>()
    private subscribed = new Set<string>()
    private desiredKline: KlineTarget | null = null
    private subscribedKline: KlineTarget | null = null
    private wantsAlarms = false
    private hasAlarmSubscription = false
    private klineRetryAt = 0
    private socket: WebSocket | null = null
    private status: BinanceTickerStatus = "connecting"
    private generation = 0
    private retryDelay = 1000
    private lastManual = -Infinity
    private lastControl = -Infinity
    private controlFailures = 0
    private nextId = 0
    private pending: Pending | null = null
    private readonly timers: Partial<Record<"idle" | "retry" | "open" | "control" | "ack", number>> = {}

    read(symbols: ReadonlySet<string>, now = Date.now()): TickerSnapshot {
        const snapshot = emptyTickerSnapshot(this.status)
        for (const symbol of symbols) {
            const quote = this.quotes.get(symbol)
            if (!quote || now - quote.receivedAt > RETAIN_MS) continue
            snapshot.prices[symbol] = quote.price
            snapshot.receivedAtBySymbol[symbol] = quote.receivedAt
            if (quote.sourceTime !== null) snapshot.sourceTimeBySymbol[symbol] = quote.sourceTime
            snapshot.liveBySymbol[symbol] = this.status === "connected" && this.hasStream(symbol)
                && quote.generation === this.generation && quote.sourceTime !== null
                && now - quote.sourceTime >= -5000 && now - quote.sourceTime <= 90_000
        }
        return snapshot
    }

    watch(interest: Interest) {
        if (!this.interests.size) {
            window.addEventListener("offline", this.offline)
            window.addEventListener("online", this.online)
        }
        this.clear("idle")
        this.interests.add(interest)
        this.sync()
        return () => {
            if (!this.interests.delete(interest)) return
            this.sync()
            if (!this.interests.size) {
                window.removeEventListener("offline", this.offline)
                window.removeEventListener("online", this.online)
            }
        }
    }

    watchKline(target: KlineTarget, receive: (bar: BinanceKline | null) => void) {
        return this.watch({ symbols: NO_SYMBOLS, kline: { target, receive }, notify: () => {
            if (this.status !== "connected") receive(null)
        } })
    }

    watchAlarms(receive: (notice: AdvancedAlarmNotice) => void, ready: () => void) {
        const remove = this.watch({ symbols: NO_SYMBOLS, alarms: { receive, ready }, notify: () => {} })
        if (this.hasAlarmSubscription) ready()
        return remove
    }

    reset() {
        this.interests.clear()
        this.desired.clear()
        this.desiredKline = null
        this.wantsAlarms = false
        this.quotes.clear()
        this.clear("idle")
        this.clear("retry")
        this.retire()
        this.status = "connecting"
        this.retryDelay = 1000
        this.controlFailures = 0
        this.lastManual = -Infinity
        window.removeEventListener("offline", this.offline)
        window.removeEventListener("online", this.online)
    }

    reconnect() {
        const now = Date.now()
        if (!this.hasInterest() || window.navigator.onLine === false || now - this.lastManual < 1000) return
        this.lastManual = now
        this.clear("retry")
        this.retire()
        this.retryDelay = 1000
        this.connect(true)
    }

    private clear(name: keyof BinanceTickerFeed["timers"]) {
        const timer = this.timers[name]
        if (timer !== undefined) window.clearTimeout(timer)
        delete this.timers[name]
    }

    private after(name: keyof BinanceTickerFeed["timers"], ms: number, action: () => void) {
        this.clear(name)
        const timer = window.setTimeout(() => {
            if (this.timers[name] !== timer) return
            delete this.timers[name]
            action()
        }, ms)
        this.timers[name] = timer
    }

    private notify(symbol?: string) {
        for (const interest of this.interests) {
            if (symbol === undefined || interest.symbols.has(symbol)) interest.notify(symbol)
        }
    }

    private hasStream(symbol: string) {
        return this.subscribed.has(symbol) || (this.pending?.kind === "ticker" && this.pending.symbols.includes(symbol))
    }

    private hasInterest() {
        return this.desired.size > 0 || this.desiredKline !== null || this.wantsAlarms
    }

    private setStatus(status: BinanceTickerStatus) {
        if (status === this.status) return
        this.status = status
        this.notify()
    }

    private sync() {
        const symbols = new Set<string>()
        let chart: KlineTarget | null = null
        let alarms = false
        for (const interest of this.interests) {
            for (const symbol of interest.symbols) symbols.add(symbol)
            if (interest.kline) chart = interest.kline.target
            if (interest.alarms) alarms = true
        }
        this.desired = new Set([...symbols].slice(0, MAX_STREAMS))
        if (!sameTarget(this.desiredKline, chart)) this.klineRetryAt = 0
        this.desiredKline = chart
        this.wantsAlarms = alarms
        if (!this.hasInterest()) {
            this.clear("retry")
            this.clear("control")
            if (this.socket) this.after("idle", 1500, () => {
                this.retire()
                this.status = "connecting"
            })
            return
        }
        if (window.navigator.onLine === false) this.offline()
        else if (!this.socket && this.timers.retry === undefined) this.connect()
        else this.reconcile()
    }

    private retire() {
        this.authenticated = false
        this.generation++
        this.clear("ack")
        this.clear("open")
        this.clear("control")
        this.pending = null
        this.subscribed.clear()
        this.subscribedKline = null
        this.hasAlarmSubscription = false
        this.klineRetryAt = 0
        const socket = this.socket
        this.socket = null
        if (!socket) return
        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null
        if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
            socket.close(1000, "Ticker connection retired")
        }
    }

    private retry() {
        if (!this.hasInterest()) return
        if (window.navigator.onLine === false) { this.setStatus("offline"); return }
        this.setStatus("reconnecting")
        const controlDelay = this.controlFailures ? Math.min(2000 * 2 ** (this.controlFailures - 1), 10_000) : 0
        this.after("retry", Math.max(this.retryDelay, controlDelay), () => this.connect(true))
        this.retryDelay = Math.min(this.retryDelay * 2, 10_000)
    }

    private disconnect(socket: WebSocket, controlFailure = false) {
        if (this.socket !== socket) return
        if (controlFailure) this.controlFailures++
        this.retire()
        this.retry()
    }

    private readonly offline = () => {
        this.clear("retry")
        this.retire()
        this.setStatus("offline")
    }

    private readonly online = () => {
        if (this.hasInterest() && !this.socket && this.timers.retry === undefined) this.connect(true)
    }

    private connect(retrying = false) {
        if (window.navigator.onLine === false) { this.setStatus("offline"); return }
        this.setStatus(retrying ? "reconnecting" : "connecting")
        let socket: WebSocket
        try {
            socket = new WebSocket(this.url())
        } catch {
            this.retry()
            return
        }
        this.socket = socket
        const disconnected = () => this.disconnect(socket)
        socket.onopen = () => {
            if (this.socket !== socket) return
            const authenticate = (token: string | null) => {
                if (this.socket !== socket) return
                if (!token) { this.retire(); this.setStatus("offline"); return }
                try { socket.send(JSON.stringify({ type: "auth", token })) }
                catch { disconnected() }
            }
            try {
                const ticket = this.ticket()
                if (typeof ticket === "string" || ticket === null) authenticate(ticket)
                else void ticket.then(authenticate, disconnected)
            } catch { disconnected() }
        }
        socket.onmessage = event => {
            if (this.socket !== socket || typeof event.data !== "string") return
            this.receive(socket, event.data)
        }
        socket.onerror = disconnected
        socket.onclose = event => {
            if (this.socket !== socket) return
            if (event.code === 4401 || event.code === 4403) {
                this.retire()
                this.quotes.clear()
                this.setStatus("offline")
            } else disconnected()
        }
        this.after("open", 20_000, disconnected)
    }

    private reconcile() {
        const socket = this.socket
        if (!this.authenticated || !socket || socket.readyState !== WebSocket.OPEN || this.pending) return
        const removed = [...this.subscribed].filter(symbol => !this.desired.has(symbol))
        const symbols = [...this.desired]
        const now = Date.now()
        const chartChanged = !sameTarget(this.subscribedKline, this.desiredKline)
        const sendChart = chartChanged && now >= this.klineRetryAt
        const sendAlarms = this.wantsAlarms && !this.hasAlarmSubscription
        if (!sendAlarms && !sendChart && !removed.length && symbols.every(symbol => this.subscribed.has(symbol))) {
            if (chartChanged) this.after("control", this.klineRetryAt - now, () => this.reconcile())
            return
        }
        const wait = this.lastControl + CONTROL_INTERVAL_MS - now
        if (wait > 0) { this.after("control", wait, () => this.reconcile()); return }
        const id = ++this.nextId
        const target = this.desiredKline
        this.pending = sendAlarms ? { id, kind: "alarms" } : sendChart ? { id, kind: "kline", target } : { id, kind: "ticker", symbols }
        this.lastControl = now
        const fail = () => this.disconnect(socket, true)
        this.after("ack", 8000, fail)
        try {
            socket.send(JSON.stringify(sendAlarms ? { id, action: "subscribe_alarms" }
                : sendChart ? { id, action: "subscribe_kline", symbol: target?.symbol ?? null, interval: target?.interval }
                    : { id, action: "subscribe_tickers", symbols }))
        } catch {
            this.clear("ack")
            fail()
        }
    }

    private receive(socket: WebSocket, raw: string) {
        let message: unknown
        try { message = JSON.parse(raw) } catch { return }
        if (!isRecord(message)) return
        if (!this.authenticated) {
            if (message.type !== "authenticated") return
            this.authenticated = true
            this.clear("open")
            this.retryDelay = 1000
            this.lastControl = -Infinity
            this.setStatus("connected")
            this.reconcile()
            return
        }
        const command = this.pending
        if (command && message.id === command.id) {
            this.clear("ack")
            this.pending = null
            if (command.kind === "kline" && message.error === "kline_capacity") {
                this.subscribedKline = null
                if (sameTarget(command.target, this.desiredKline)) this.klineRetryAt = Date.now() + 30_000
                this.reconcile()
                return
            }
            if (message.result !== null) { this.disconnect(socket, true); return }
            this.controlFailures = 0
            if (command.kind === "alarms") {
                this.hasAlarmSubscription = true
                for (const interest of this.interests) interest.alarms?.ready()
            } else if (command.kind === "kline") {
                this.subscribedKline = command.target
            } else {
                const next = new Set(command.symbols)
                for (const symbol of this.subscribed) {
                    const record = this.quotes.get(symbol)
                    if (record && !next.has(symbol)) record.generation = -1
                }
                this.subscribed = next
            }
            this.reconcile()
            return
        }
        if (message.type === "market_version" && message.market === "BIST" &&
            typeof message.version === "number" && Number.isSafeInteger(message.version)) {
            if (typeof window !== "undefined") window.dispatchEvent(new Event("rapot:bist-version"))
        } else if (message.type === "ticker_delta" && Array.isArray(message.data)) {
            for (const row of message.data) this.receiveQuote(row)
        } else if (message.type === "kline") {
            this.receiveKline(message.data)
        } else if (message.type === "alarm_triggered" && (this.hasAlarmSubscription || this.pending?.kind === "alarms")) {
            this.receiveAlarm(message.data)
        }
    }

    private receiveAlarm(value: unknown) {
        if (!isRecord(value) || value.engine !== "advanced") return
        const { id, symbol, market, rule_name, timeframe } = value
        if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 ||
            typeof symbol !== "string" || !/^[A-Z0-9]{1,32}$/.test(symbol) ||
            (market !== "BIST" && market !== "Kripto") || typeof rule_name !== "string" || !rule_name.trim()) return
        const notice: AdvancedAlarmNotice = { id, symbol, market, rule_name: rule_name.slice(0, 80), refresh_history: value.refresh_history === true,
            ...(typeof timeframe === "string" && timeframe.length <= 10 ? { timeframe } : {}) }
        for (const interest of this.interests) interest.alarms?.receive(notice)
    }

    private receiveKline(value: unknown) {
        if (!isRecord(value) || typeof value.symbol !== "string" || typeof value.interval !== "string") return
        const target = { symbol: value.symbol, interval: value.interval }
        const pending = this.pending?.kind === "kline" ? this.pending.target : null
        if (!sameTarget(target, this.desiredKline) || (!sameTarget(target, this.subscribedKline) && !sameTarget(target, pending))) return

        const { time, open, high, low, close, volume, isClosed } = value
        if (typeof time !== "number" || !Number.isSafeInteger(time) || time <= 0 || time > Date.now() + 5000 ||
            typeof open !== "number" || typeof high !== "number" || typeof low !== "number" ||
            typeof close !== "number" || typeof volume !== "number" || typeof isClosed !== "boolean" ||
            ![open, high, low, close, volume].every(Number.isFinite) || volume < 0 || low <= 0 ||
            low > Math.min(open, close) || high < Math.max(open, close)) return

        const bar = { ...target, time, open, high, low, close, volume, isClosed, receivedAt: Date.now() }
        for (const interest of this.interests) {
            if (interest.kline && sameTarget(interest.kline.target, target)) interest.kline.receive(bar)
        }
    }

    private receiveQuote(ticker: unknown) {
        if (!isRecord(ticker) || typeof ticker.symbol !== "string") return
        const symbol = ticker.symbol.toUpperCase()
        if (!this.desired.has(symbol) || !this.hasStream(symbol)) return
        const price = numericField(ticker.price)
        if (price === null || price <= 0) return
        const parsed = typeof ticker.timestamp === "string" ? Date.parse(ticker.timestamp) : NaN
        const sourceTime = Number.isFinite(parsed) ? parsed : null
        const previous = this.quotes.get(symbol)
        if (sourceTime !== null && previous?.latestSourceTime != null && sourceTime < previous.latestSourceTime) return
        this.quotes.delete(symbol)
        this.quotes.set(symbol, {
            price: { price, change: numericField(ticker.priceChangePercent), priceChange: numericField(ticker.priceChange),
                ...(ticker.high24h != null ? { high24h: numericField(ticker.high24h) } : {}),
                ...(ticker.low24h != null ? { low24h: numericField(ticker.low24h) } : {}),
                ...(ticker.volume24h != null ? { volume24h: numericField(ticker.volume24h) } : {}),
            },
            receivedAt: Date.now(), sourceTime,
            latestSourceTime: sourceTime ?? previous?.latestSourceTime ?? null, generation: sourceTime !== null && Math.abs(Date.now() - sourceTime) <= 90_000 ? this.generation : -1,
        })
        if (this.quotes.size > MAX_STREAMS) this.quotes.delete(this.quotes.keys().next().value!)
        this.notify(symbol)
    }
}
