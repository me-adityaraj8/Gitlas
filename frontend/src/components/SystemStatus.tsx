import { useQuery } from '@tanstack/react-query'

import { api, ApiError } from '../lib/api'
import type { Health } from '../lib/types'

type Light = 'up' | 'down' | 'unknown'

function Indicator({ label, state }: { label: string; state: Light }) {
  const color = state === 'up' ? 'bg-ready' : state === 'down' ? 'bg-failed' : 'bg-mist-faint'
  const text = state === 'up' ? 'online' : state === 'down' ? 'offline' : 'checking'
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`size-2 rounded-full ${color}`} aria-hidden="true" />
      <span className="text-mist-muted">
        {label} <span className="text-mist">{text}</span>
      </span>
    </span>
  )
}

/** Live status of the API and its database, refreshed every 15 seconds. */
export function SystemStatus() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      try {
        return await api<Health>('/api/health')
      } catch (error) {
        // A 503 still carries a useful body, but api() throws on it; treat it as "database down".
        if (error instanceof ApiError && error.status === 503) {
          return { status: 'degraded', database: 'down', semantic_search: false, assistant: false } as Health
        }
        throw error
      }
    },
    refetchInterval: 15_000,
    retry: false,
  })

  const apiState: Light = health.isPending ? 'unknown' : health.isError ? 'down' : 'up'
  const dbState: Light = health.isPending
    ? 'unknown'
    : health.data?.database === 'up'
      ? 'up'
      : 'down'

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]" role="status">
      <Indicator label="API" state={apiState} />
      <Indicator label="Database" state={dbState} />
    </div>
  )
}
