export const ALARM_SOUND_KEY = "rapot.alarm-sound.v1"
let context: AudioContext | undefined
let lastPlayed = -Infinity

export function alarmSoundEnabled() {
    try { return window.localStorage.getItem(ALARM_SOUND_KEY) === "true" }
    catch { return false }
}

export function setAlarmSoundEnabled(enabled: boolean) {
    if (enabled) window.localStorage.setItem(ALARM_SOUND_KEY, "true")
    else window.localStorage.removeItem(ALARM_SOUND_KEY)
}

export async function armAlarmSound() {
    if (!context || context.state === "closed") context = new AudioContext()
    if (context.state !== "running") await context.resume()
    return context.state === "running"
}

export function playAlarmSound() {
    if (!alarmSoundEnabled() || context?.state !== "running") return
    const playedAt = performance.now()
    if (playedAt - lastPlayed < 1000) return
    lastPlayed = playedAt
    const now = context.currentTime
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.setValueAtTime(660, now)
    oscillator.frequency.setValueAtTime(880, now + 0.09)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21)
    oscillator.connect(gain).connect(context.destination)
    oscillator.addEventListener("ended", () => { oscillator.disconnect(); gain.disconnect() }, { once: true })
    oscillator.start(now)
    oscillator.stop(now + 0.22)
}

export function enableAlarmSoundOnInteraction() {
    const options = { capture: true } as const
    function release() {
        window.removeEventListener("click", unlock, options)
        window.removeEventListener("keydown", unlock, options)
    }
    function unlock() {
        if (alarmSoundEnabled()) void armAlarmSound().then(ready => { if (ready) release() }).catch(() => {})
    }
    window.addEventListener("click", unlock, options)
    window.addEventListener("keydown", unlock, options)
    return release
}
