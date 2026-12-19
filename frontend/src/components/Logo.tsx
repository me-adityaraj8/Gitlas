/** The ReadTheRepo mark: a lens over one highlighted line of code (same as public/favicon.svg). */
export function Logo({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="14" cy="14" r="8.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <rect x="9.5" y="12.5" width="9" height="3" rx="1" fill="#f2b544" />
      <path d="M20.5 20.5 27 27" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight">
      <Logo />
      ReadTheRepo
    </span>
  )
}
