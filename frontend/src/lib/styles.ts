/** Shared Tailwind class strings, for elements that can't use the components in ui.tsx. */

import type { FileRole } from './types'

export type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const BUTTON_BASE =
  'inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55'

const BUTTON_VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-canvas shadow-[0_1px_2px_rgb(7_23_27/0.18)] hover:bg-ink/88',
  secondary:
    'border border-line-strong bg-panel text-ink shadow-[0_1px_1px_rgb(7_23_27/0.04)] hover:border-ink-faint hover:bg-raised',
  ghost: 'text-ink-muted hover:bg-raised hover:text-ink',
  danger: 'border border-failed/40 text-failed hover:bg-failed/10',
}

// Button ki Tailwind classes variant (primary, secondary, ghost, danger) ke hisaab se deta hai,
// taaki link aur button ek jaise dikhein.
export function buttonClass(variant: Variant = 'secondary', extra = ''): string {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${extra}`
}

export const inputClass =
  'h-10 w-full rounded-lg border border-line-strong bg-panel px-3 text-[15px] text-ink placeholder:text-ink-faint focus:border-ink-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-accent'

/** The dot beside a file on the map, by the part it plays. */
export const ROLE_COLORS: Record<FileRole, string> = {
  routes: 'bg-role-routes',
  components: 'bg-role-components',
  library: 'bg-role-library',
  config: 'bg-role-config',
  tests: 'bg-role-tests',
  examples: 'bg-role-examples',
}
