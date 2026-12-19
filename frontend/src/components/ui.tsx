/** Small building blocks used across pages: buttons, notices, loaders and status marks. */
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'

import { errorText } from '../lib/api'
import { buttonClass } from '../lib/styles'
import type { Variant } from '../lib/styles'
import type { RepoStatus } from '../lib/types'

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />
}

export function ButtonLink({
  variant = 'secondary',
  className = '',
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={buttonClass(variant, className)} {...props} />
}

export function Spinner({ className = 'size-4' }: { className?: string }) {
  return <LoaderCircle className={`animate-spin ${className}`} aria-hidden="true" />
}

export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-60 place-items-center text-mist-muted" role="status">
      <span className="inline-flex items-center gap-2 text-sm">
        <Spinner /> {label}
      </span>
    </div>
  )
}

type Tone = 'info' | 'warning' | 'error' | 'success'

const TONES: Record<Tone, { box: string; icon: typeof Info }> = {
  info: { box: 'border-hairline-strong bg-slate text-mist-muted', icon: Info },
  warning: { box: 'border-highlight/30 bg-highlight/5 text-mist', icon: TriangleAlert },
  error: { box: 'border-failed/35 bg-failed/5 text-mist', icon: CircleAlert },
  success: { box: 'border-ready/30 bg-ready/5 text-mist', icon: CircleCheck },
}

const ICON_COLORS: Record<Tone, string> = {
  info: 'text-mist-faint',
  warning: 'text-highlight',
  error: 'text-failed',
  success: 'text-ready',
}

export function Notice({
  tone = 'info',
  children,
  action,
  className = '',
}: {
  tone?: Tone
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  const { box, icon: Icon } = TONES[tone]
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${box} ${className}`}
      role={tone === 'error' ? 'alert' : undefined}
    >
      <Icon className={`mt-0.5 size-4 shrink-0 ${ICON_COLORS[tone]}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}

export function ErrorNotice({
  error,
  onRetry,
  className = '',
}: {
  error: unknown
  onRetry?: () => void
  className?: string
}) {
  return (
    <Notice
      tone="error"
      className={className}
      action={
        onRetry && (
          <button type="button" onClick={onRetry} className="text-sm text-mist underline">
            Try again
          </button>
        )
      }
    >
      {errorText(error)}
    </Notice>
  )
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-hairline-strong px-6 py-8">
      {icon && <div className="text-mist-faint">{icon}</div>}
      <h2 className="text-base">{title}</h2>
      {children && <div className="max-w-prose text-sm text-mist-muted">{children}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}

const STATUS: Record<RepoStatus, { dot: string; label: string }> = {
  ready: { dot: 'bg-ready', label: 'Ready' },
  indexing: { dot: 'bg-working animate-pulse', label: 'Indexing' },
  queued: { dot: 'bg-working/60', label: 'Queued' },
  failed: { dot: 'bg-failed', label: 'Failed' },
}

export function StatusDot({ status }: { status: RepoStatus }) {
  return (
    <span
      className={`inline-block size-2 shrink-0 rounded-full ${STATUS[status].dot}`}
      aria-hidden="true"
    />
  )
}

export function StatusLabel({ status }: { status: RepoStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-mist-muted">
      <StatusDot status={status} />
      {STATUS[status].label}
    </span>
  )
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100)
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-hairline"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div
        className="h-full rounded-full bg-working transition-[width] duration-500"
        style={{ width: `${Math.max(percent, 3)}%` }}
      />
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-hairline-strong bg-slate-raised px-1.5 py-px font-mono text-[11px] text-mist-muted">
      {children}
    </kbd>
  )
}

/** A file path with the folder dimmed, so the file name stands out. */
export function PathLabel({ path, className = '' }: { path: string; className?: string }) {
  const slash = path.lastIndexOf('/')
  return (
    <span className={`font-mono break-all ${className}`}>
      {slash >= 0 && <span className="text-mist-faint">{path.slice(0, slash + 1)}</span>}
      <span>{path.slice(slash + 1)}</span>
    </span>
  )
}

/** A heading block that starts each page. */
export function PageHeader({
  title,
  children,
  actions,
}: {
  title: ReactNode
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl">{title}</h1>
        {children && <div className="mt-1.5 text-sm text-mist-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** A section title inside a page. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[15px]">{children}</h2>
      {aside && <div className="text-[13px] text-mist-faint">{aside}</div>}
    </div>
  )
}
