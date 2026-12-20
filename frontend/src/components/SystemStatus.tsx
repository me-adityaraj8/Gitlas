import { useHealth } from '../lib/queries'

type Light = 'up' | 'down' | 'unknown'

// Ek service ki light dikhata hai: hara online, laal offline, ya grey checking.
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

// API aur database ka live status dikhata hai (useHealth se), taaki backend band ho toh turant pata
// chale.
/** Live status of the API and its database. */
export function SystemStatus() {
  const health = useHealth()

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
