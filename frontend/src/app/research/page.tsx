"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { PageShell } from "@/components/ui/page-shell"
import { API_BASE_URL, fetchApi } from "@/lib/api/core"
import { usePrivateMarket } from "@/lib/hooks/use-private-market"

interface SavedResearch {
    id: string
    name: string
    operation: string
    params: Record<string, unknown>
}

export default function ResearchPage() {
    const { allowed, sessionKey } = usePrivateMarket()
    const saved = useQuery({
        queryKey: ["research-saved", sessionKey],
        queryFn: ({ signal }) => fetchApi<SavedResearch[]>(API_BASE_URL + "/research/saved", { signal }),
        enabled: allowed,
        retry: false,
    })

    return <PageShell label="Kişisel çalışma alanı" title="Araştırma Merkezi">
        <p className="text-sm text-muted-foreground">Yeni araştırma sorguları için veri kaynağı yapılandırılmadı.</p>
        {!allowed ? <Link className="inline-flex min-h-11 items-center underline" href="/login?next=%2Fresearch">Kayıtlı çalışmaları görmek için giriş yap</Link> :
            <section className="space-y-3 border border-border bg-surface p-4" aria-labelledby="saved-research">
                <h2 id="saved-research" className="text-sm font-medium">Kayıtlı çalışmalar</h2>
                {saved.isPending && <p role="status" className="text-sm text-muted-foreground">Çalışmalar yükleniyor…</p>}
                {saved.isError && <p role="alert" className="text-sm text-loss">Kayıtlı çalışmalar alınamadı.</p>}
                {saved.data?.length === 0 && <p className="text-sm text-muted-foreground">Kayıtlı çalışma yok.</p>}
                {saved.data?.map(item => <details key={item.id} className="border-t border-border py-2 text-sm">
                    <summary className="cursor-pointer">{item.name}</summary>
                    <p className="mt-2 text-muted-foreground">{item.operation}</p>
                    <pre className="mt-2 overflow-auto text-xs">{JSON.stringify(item.params, null, 2)}</pre>
                </details>)}
            </section>}
    </PageShell>
}
