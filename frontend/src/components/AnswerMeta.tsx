/** How well an answer is supported, and what it cost: shared by answers and the guide. */
import { CircleAlert, CircleCheck, CircleDashed } from 'lucide-react'

import type { Evidence } from '../lib/types'

const EVIDENCE: Record<Evidence, { label: string; className: string; icon: typeof CircleCheck }> = {
  sufficient: { label: 'Supported by the code', className: 'text-ready', icon: CircleCheck },
  partial: { label: 'Partly supported by the code', className: 'text-mist-muted', icon: CircleDashed },
  insufficient: {
    label: 'Not enough evidence in the indexed code',
    className: 'text-failed',
    icon: CircleAlert,
  },
}

// Jawab code se kitna supported hai (poora, aadha, ya nahi) uska icon aur label dikhata hai. Isse
// user ko pata chalta hai ki jawab pe kitna bharosa karna hai.
export function EvidenceLabel({ evidence }: { evidence: Evidence | null }) {
  if (!evidence) return null
  const { label, className, icon: Icon } = EVIDENCE[evidence]
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  )
}

// Jawab kis model ne diya, kitne tokens lage aur kitna time laga, yeh chhote text mein dikhata hai.
export function UsageMeta({
  model,
  inputTokens,
  outputTokens,
  latencyMs,
}: {
  model: string | null
  inputTokens: number | null
  outputTokens: number | null
  latencyMs: number | null
}) {
  if (!model) return null
  return (
    <span className="inline-flex flex-wrap gap-x-3 gap-y-1 text-mist-faint">
      <span className="font-mono">{model}</span>
      {inputTokens !== null && outputTokens !== null && (
        <span className="tabular-nums">
          {inputTokens.toLocaleString()} in, {outputTokens.toLocaleString()} out tokens
        </span>
      )}
      {latencyMs !== null && <span className="tabular-nums">{(latencyMs / 1000).toFixed(1)} s</span>}
    </span>
  )
}
