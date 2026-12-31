import exchangeDays from "./exchange-days.json"

type Exchange = keyof typeof exchangeDays
type YearDays = { closed: string[]; half: string[] }
const hours = {
    BIST: ["Europe/Istanbul", 580, 1090, 760],
    NYSE: ["America/New_York", 570, 960, 780],
    LSE: ["Europe/London", 480, 990, 750],
    TSE: ["Asia/Tokyo", 540, 930, 930],
} as const
const clocks = new Map<Exchange, Intl.DateTimeFormat>()

export function exchangeSessionLabel(exchange: Exchange, now: number): string {
    if (!Number.isFinite(new Date(now).getTime()) || now <= 0) return "Seans takvimi bekleniyor"
    const [zone, opens, closes, earlyClose] = hours[exchange]
    let clock = clocks.get(exchange)
    if (!clock) {
        clock = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit",
            day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        clocks.set(exchange, clock)
    }
    const { year, month, day, weekday, hour, minute } = Object.fromEntries(clock.formatToParts(now).map(part => [part.type, part.value]))
    if (weekday === "Sat" || weekday === "Sun") return "Seans kapalı · Hafta sonu"
    const calendar = (exchangeDays[exchange] as Record<string, YearDays>)[year]
    if (!calendar) return "Güncel seans takvimi bekleniyor"
    const dayKey = `${month}-${day}`
    if (calendar.closed.includes(dayKey)) return "Seans kapalı · Resmî tatil"
    const halfDay = calendar.half.includes(dayKey)
    const minutes = Number(hour) * 60 + Number(minute)
    if (exchange === "TSE" && minutes >= 690 && minutes < 750) return "Seans arası · Öğle molası"
    if (minutes < opens || minutes >= (halfDay ? earlyClose : closes)) return "Seans kapalı · Planlanan saatler dışında"
    if (exchange === "BIST" && minutes >= (halfDay ? 750 : 1080)) return "Planlı seans · Kapanış işlemleri"
    if (exchange === "BIST" && minutes < 600) return "Planlı seans · Açılış işlemleri"
    return halfDay ? "Planlı seans · Yarım gün" : "Planlı seans saatleri"
}

export function bistSessionLabel(now: number): string {
    return exchangeSessionLabel("BIST", now)
}
