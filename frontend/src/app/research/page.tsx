"use client"

import Link from "next/link"
import { ResearchWorkspace } from "@/components/research/research-workspace"
import { PageShell } from "@/components/ui/page-shell"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"

export default function ResearchPage() {
  const { allowed, sessionKey } = usePrivateMarket()
  if (allowed) return <ResearchWorkspace key={sessionKey} sessionKey={sessionKey} />

  return <PageShell label="Kişisel çalışma alanı" title="Araştırma Merkezi">
    <Link className="inline-flex min-h-11 items-center underline" href="/login?next=%2Fresearch">
      Kayıtlı şablonlar için yönetici girişi
    </Link>
  </PageShell>
}
