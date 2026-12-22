/** Shared Tailwind class strings, for elements that can't use the components in ui.tsx. */

import type { FileRole } from './types'

export type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const BUTTON_BASE =
  'inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-[5px] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55'

const BUTTON_VARIANTS: Record<Variant, string> = {
  primary:
    'border border-highlight-soft bg-highlight text-highlight-ink shadow-[inset_0_-2px_0_rgb(120_82_10/0.45)] hover:bg-highlight-soft',
  secondary:
    'border border-hairline-strong bg-slate text-mist hover:border-highlight/50 hover:bg-slate-raised',
  ghost: 'text-mist-muted hover:bg-slate-raised hover:text-mist',
  danger: 'border border-failed/40 text-failed hover:bg-failed/10',
}

// Button ki Tailwind classes variant (primary, secondary, ghost, danger) ke hisaab se deta hai,
// taaki link aur button ek jaise dikhein.
export function buttonClass(variant: Variant = 'secondary', extra = ''): string {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${extra}`
}

export const inputClass =
  'h-10 w-full rounded-md border border-hairline-strong bg-graphite px-3 text-[15px] text-mist placeholder:text-mist-faint focus:border-highlight/60 focus:outline-none focus-visible:outline-2 focus-visible:outline-highlight'

/** The dot beside a file on the map, by the part it plays. */
export const ROLE_COLORS: Record<FileRole, string> = {
  routes: 'bg-highlight',
  components: 'bg-[#e0967c]',
  library: 'bg-[#c9b48a]',
  config: 'bg-ready',
  tests: 'bg-working',
  examples: 'bg-mist-faint',
}
