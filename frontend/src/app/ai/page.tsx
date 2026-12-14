import { AITerminal } from "@/components/ai/ai-terminal"
import { resolveAnalysisContext, type AnalysisSearchParams } from "@/lib/ai-analysis-context"

export default async function AIPage({ searchParams }: { searchParams?: Promise<AnalysisSearchParams> }) {
  return <AITerminal initialContext={resolveAnalysisContext(await searchParams)} />
}
