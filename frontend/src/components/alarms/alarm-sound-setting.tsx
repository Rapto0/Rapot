"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { ALARM_SOUND_KEY, alarmSoundEnabled, armAlarmSound, playAlarmSound, setAlarmSoundEnabled } from "@/lib/alarm-sound"

export function AlarmSoundSetting({ onChange }: { onChange?: () => void }) {
    const [enabled, setEnabled] = useState(false)
    const [message, setMessage] = useState("")
    useEffect(() => {
        function update(event?: StorageEvent) {
            if (!event || event.key === null || event.key === ALARM_SOUND_KEY) {
                setEnabled(alarmSoundEnabled())
                setMessage("")
            }
        }
        update()
        window.addEventListener("storage", update)
        return () => window.removeEventListener("storage", update)
    }, [])

    function toggle() {
        const nextEnabled = !alarmSoundEnabled()
        try {
            setAlarmSoundEnabled(nextEnabled)
            setEnabled(nextEnabled)
            setMessage("")
            onChange?.()
        } catch {
            setMessage("Ses tercihi kaydedilemedi. Tarayıcı depolama izinlerini kontrol edin.")
            return
        }
        if (nextEnabled) {
            const reportBlockedSound = () => {
                if (alarmSoundEnabled()) setMessage("Ses tercihi kaydedildi. Tarayıcının ses izinlerini kontrol edin.")
            }
            void armAlarmSound().then(ready => {
                if (ready) playAlarmSound()
                else reportBlockedSound()
            }).catch(reportBlockedSound)
        }
    }

    return <div className="space-y-1">
        <Button type="button" variant="outline" size="sm" className="min-h-11" aria-pressed={enabled} onClick={toggle}>
            Sesli uyarı <span aria-hidden="true">{enabled ? "· Açık" : "· Kapalı"}</span>
        </Button>
        {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
    </div>
}
