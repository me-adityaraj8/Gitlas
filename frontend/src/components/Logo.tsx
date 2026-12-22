// Gitlas ka logo: mota "G" jiska beech ka danda compass ki needle hai. Ek hi shape hai, isliye 16px
// ke tab icon mein bhi saaf dikhta hai. G text ka rang leta hai, needle accent ka.
/** The Gitlas mark: a G whose crossbar is a compass needle (same as public/favicon.svg). */
export function Logo({ className = 'size-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M24.1 7.9A11.5 11.5 0 1 0 27.2 18.6" fill="none" stroke="currentColor" strokeWidth="5" />
      <path d="M30 12.6V18.6L12.5 15.6Z" className="fill-accent" />
    </svg>
  )
}

// Logo aur "Gitlas" naam saath mein, top bar aur landing page ke liye.
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 align-top text-[17px] text-ink font-semibold tracking-[-0.03em]">
      <Logo className="size-[22px]" />
      Gitlas
    </span>
  )
}
