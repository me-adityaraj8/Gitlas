import { Moon, Sun } from 'lucide-react'

import { setTheme, useTheme } from '../lib/theme'

// Light aur dark ke beech badalne wala button. Icon woh dikhata hai jo click karne pe milega.
export function ThemeToggle() {
  const next = useTheme() === 'dark' ? 'light' : 'dark'
  const Icon = next === 'dark' ? Moon : Sun
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-raised hover:text-ink"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  )
}
