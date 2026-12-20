/** Shared Tailwind class strings, for elements that can't use the components in ui.tsx. */

export type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const BUTTON_BASE =
  'inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md px-3.5 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55'

const BUTTON_VARIANTS: Record<Variant, string> = {
  primary: 'bg-mist text-graphite hover:bg-white',
  secondary:
    'border border-hairline-strong bg-slate text-mist hover:border-mist-faint hover:bg-slate-raised',
  ghost: 'text-mist-muted hover:bg-slate-raised hover:text-mist',
  danger: 'border border-failed/40 text-failed hover:bg-failed/10',
}

// Button ki Tailwind classes variant (primary, secondary, ghost, danger) ke hisaab se deta hai,
// taaki link aur button ek jaise dikhein.
export function buttonClass(variant: Variant = 'secondary', extra = ''): string {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${extra}`
}

export const inputClass =
  'h-10 w-full rounded-md border border-hairline-strong bg-graphite px-3 text-[15px] text-mist placeholder:text-mist-faint focus:border-mist-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-highlight'
