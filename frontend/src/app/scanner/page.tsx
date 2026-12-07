"use client"

import Link from "next/link"
import { ScannerWorkspace } from "@/components/scanner/scanner-workspace"
import { PageShell } from "@/components/ui/page-shell"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"

export default function ScannerPage() {
  const { allowed, sessionKey } = usePrivateMarket()
  return <PageShell title="Hisse ve kripto takipçisi" width="wide">
    {allowed ? <ScannerWorkspace key={sessionKey} /> : <Link href="/login?next=%2Fscanner" className="inline-flex min-h-11 items-center self-start border border-border bg-surface px-4 text-sm">Takipçi için yönetici girişi yap</Link>}
  </PageShell>
}
