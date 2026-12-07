import { PageShell } from "@/components/ui/page-shell"

export default function CalendarPage() {
  return <PageShell label="Takvim" title="Ekonomik takvim">
    <p role="status" className="border border-border bg-surface p-4 text-sm text-muted-foreground">
      Ekonomik takvim için veri kaynağı yapılandırılmadı.
    </p>
  </PageShell>
}
