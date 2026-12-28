/** Small building blocks used across pages: buttons, notices, loaders and status marks. */
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from 'lucide-react'
import { Fragment, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'

import { ApiError, errorText } from '../lib/api'
import { buttonClass } from '../lib/styles'
import type { Variant } from '../lib/styles'
import type { RepoStatus } from '../lib/types'

// App ka standard button, variant ke hisaab se style. type="button" default hai, taaki form ke
// andar galti se submit na ho.
export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />
}

// Button jaisa dikhne wala link (React Router Link). Navigation ke liye link hi sahi hai, button
// nahi.
export function ButtonLink({
  variant = 'secondary',
  className = '',
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={buttonClass(variant, className)} {...props} />
}

// Ghoomta hua loading icon. Screen readers ke liye chhupa hai, kyunki saath ka text hi batata hai
// ki kya load ho raha hai.
export function Spinner({ className = 'size-4' }: { className?: string }) {
  return <LoaderCircle className={`animate-spin ${className}`} aria-hidden="true" />
}

// Poore page ya section ka loading state: spinner aur label. role="status" se screen reader bhi
// bolta hai.
export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-60 place-items-center text-ink-muted" role="status">
      <span className="inline-flex items-center gap-2 text-sm">
        <Spinner /> {label}
      </span>
    </div>
  )
}

type Tone = 'info' | 'warning' | 'error' | 'success'

const TONES: Record<Tone, { box: string; icon: typeof Info }> = {
  info: { box: 'border-line-strong bg-panel text-ink-muted', icon: Info },
  warning: { box: 'border-warning/35 bg-warning/6 text-ink', icon: TriangleAlert },
  error: { box: 'border-failed/35 bg-failed/5 text-ink', icon: CircleAlert },
  success: { box: 'border-ready/30 bg-ready/5 text-ink', icon: CircleCheck },
}

const ICON_COLORS: Record<Tone, string> = {
  info: 'text-ink-faint',
  warning: 'text-warning',
  error: 'text-failed',
  success: 'text-ready',
}

// Rangeen message box (info, warning, error, success) icon ke saath, aur chahiye toh ek action
// button. Error tone pe role="alert" lagta hai taaki screen reader turant bole.
export function Notice({
  tone = 'info',
  children,
  action,
  className = '',
  role = tone === 'error' ? 'alert' : undefined,
}: {
  tone?: Tone
  children: ReactNode
  action?: ReactNode
  className?: string
  role?: string
}) {
  const { box, icon: Icon } = TONES[tone]
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${box} ${className}`}
      role={role}
    >
      <Icon className={`mt-0.5 size-4 shrink-0 ${ICON_COLORS[tone]}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}

// Kisi bhi error ka saaf message dikhata hai, aur onRetry ho toh "Try again" button bhi. Har page
// ke failed request isi se dikhte hain. Limit khatam hone wala jawab (429) galti nahi hai, isliye laal
// nahi dikhta. Error ka hal kisi aur page pe ho toh `action` mein wahan ka button de sakte ho.
export function ErrorNotice({
  error,
  onRetry,
  action,
  className = '',
}: {
  error: unknown
  onRetry?: () => void
  action?: ReactNode
  className?: string
}) {
  // A limit that was reached is not a fault, so it doesn't look like one.
  const reachedLimit = error instanceof ApiError && error.status === 429
  return (
    <Notice
      tone={reachedLimit ? 'warning' : 'error'}
      role="alert"
      className={className}
      action={
        action ??
        (onRetry && (
          <button type="button" onClick={onRetry} className="text-sm text-ink underline">
            Try again
          </button>
        ))
      }
    >
      {errorText(error)}
    </Notice>
  )
}

// Jab dikhane ko kuch na ho (koi repo nahi, koi result nahi) tab ka box: kya hua aur aage kya karna
// hai.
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
    <div className="flex flex-col items-start gap-3 self-start rounded-lg border border-dashed border-line-strong px-6 py-8">
      {icon && <div className="text-ink-faint">{icon}</div>}
      <h2 className="text-base">{title}</h2>
      {children && <div className="max-w-prose text-sm text-ink-muted">{children}</div>}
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

// Repo ke status ka chhota rangeen dot (ready hara, indexing chalta hua, failed laal).
export function StatusDot({ status }: { status: RepoStatus }) {
  return (
    <span
      className={`inline-block size-2 shrink-0 rounded-full ${STATUS[status].dot}`}
      aria-hidden="true"
    />
  )
}

// Status dot ke saath status ka naam, jaise "Indexing".
export function StatusLabel({ status }: { status: RepoStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted">
      <StatusDot status={status} />
      {STATUS[status].label}
    </span>
  )
}

// Indexing ka progress bar, 0 se 1 ki value se. aria attributes se screen reader ko bhi percent
// pata chalta hai; kam se kam 3% dikhta hai taaki shuru mein bhi bar nazar aaye.
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100)
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-line"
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

// Keyboard shortcut (jaise ⌘K) ko key jaisa dikhata hai.
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line-strong bg-raised px-1.5 py-px font-mono text-[11px] text-ink-muted">
      {children}
    </kbd>
  )
}

// File path dikhata hai jisme folder halka aur file ka naam gehra ho, taaki naam turant padh sako.
// Lambi path pehle slash ke baad tootti hai (<wbr>), naam ke beech mein sirf majboori mein.
/** A file path with the folder dimmed, so the file name stands out. */
export function PathLabel({ path, className = '' }: { path: string; className?: string }) {
  const folders = path.split('/')
  const name = folders.pop()
  return (
    <span className={`font-mono wrap-anywhere ${className}`}>
      {folders.length > 0 && (
        <span className="text-ink-faint">
          {folders.map((folder, position) => (
            <Fragment key={position}>
              {folder}/<wbr />
            </Fragment>
          ))}
        </span>
      )}
      <span>{name}</span>
    </span>
  )
}

// Har page ke upar ka heading block: title, chhota description aur right side pe actions.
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
        {children && <div className="mt-1.5 text-sm text-ink-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

// Page ke andar section ka title, saath mein right side pe chhoti si extra jaankari.
/** A section title inside a page. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[15px]">{children}</h2>
      {aside && <div className="text-[13px] text-ink-faint">{aside}</div>}
    </div>
  )
}

const SHOWN = 8 // of a list, until "Show all" is clicked

// Lambi list ki pehli kuch cheezein dikhata hai aur baaki "Show all" pe. Ek bade pull request mein
// sau files ho sakti hain, aur saari lists khuli hon toh neeche wali tak koi pahunchta hi nahi.
export function Folded<T>({ items, children }: { items: T[]; children: (shown: T[]) => ReactNode }) {
  const [all, setAll] = useState(false)
  return (
    <>
      {children(all ? items : items.slice(0, SHOWN))}
      {!all && items.length > SHOWN && (
        <button type="button" onClick={() => setAll(true)} className="mt-2.5 text-[13px] text-ink-muted underline hover:text-ink">
          Show all {new Intl.NumberFormat().format(items.length)}
        </button>
      )}
    </>
  )
}
