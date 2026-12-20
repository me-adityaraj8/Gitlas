// Gitlas ka logo SVG mein: ek mudi hui map (atlas) jisme beech mein ek highlighted code line.
// currentColor se text ka rang leta hai.
/**
 * The Gitlas mark: a folded map, the atlas, with one highlighted line of code on its
 * middle panel (same as public/favicon.svg).
 */
export function Logo({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      {/* The middle panel catches a little light, like a fold. */}
      <path d="M11.5 5.5 20.5 9v17.5l-9-3.5Z" fill="currentColor" opacity="0.16" />
      <path
        d="M4 9 11.5 5.5 20.5 9 28 5.5V23l-7.5 3.5-9-3.5L4 26.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <path d="M11.5 5.5V23M20.5 9v17.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13" y="14.5" width="6" height="3" rx="1" fill="#f2b544" />
    </svg>
  )
}

// Logo aur "Gitlas" naam saath mein, top bar aur landing page ke liye.
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight">
      <Logo />
      Gitlas
    </span>
  )
}
