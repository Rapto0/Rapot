"use client"

import Link from "next/link"
import { ScannerWorkspace } from "@/components/scanner/scanner-workspace"
import { PageShell } from "@/components/ui/page-shell"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"

export default function ScannerPage() {
  const { allowed, sessionKey } = usePrivateMarket()
  return (
    <PageShell
      label="Çoklu Periyot Analiz Matrisi"
      title="Hisse ve kripto takipçisi"
      description="25 görünür sembol × 16 RSI(14) zaman dilimi matrisini gerçek zamanlı filtreleyin, çoklu periyot koşullarına göre sıralayın ve formül korumalı CSV olarak dışa aktarın."
      width="wide"
    >
      {allowed ? (
        <ScannerWorkspace key={sessionKey} />
      ) : (
        <div className="terminal-panel max-w-lg space-y-3 rounded-sm p-5">
          <p className="text-sm text-muted-foreground">
            16 periyotlu RSI takip matrisine, kayıtlı izleme listesi filtrelerine ve CSV dışa aktarma araçlarına erişmek için yönetici hesabınızla oturum açın.
          </p>
          <Link
            href="/login?next=%2Fscanner"
            className="inline-flex min-h-10 items-center rounded-sm border border-brand/50 bg-brand/15 px-4 text-xs font-semibold text-foreground transition-colors hover:bg-brand/25"
          >
            Takipçi için yönetici girişi yap
          </Link>
        </div>
      )}
    </PageShell>
  )
}
