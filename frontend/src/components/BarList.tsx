/**
 * A ranked list with a bar under each row, scaled to the largest value.
 * Used for languages, folders and the most imported files.
 */
import type { ReactNode } from 'react'

export type BarItem = { key: string; label: ReactNode; value: number; detail?: string }

// Ranked list jisme har row ke neeche bar sabse badi value ke hisaab se scale hota hai. Languages,
// folders aur most imported files isi se dikhte hain.
export function BarList({ items, unit }: { items: BarItem[]; unit: string }) {
  const max = Math.max(...items.map((item) => item.value), 1)
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.key} className="text-[13px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-mist">{item.label}</span>
            <span className="shrink-0 text-mist-faint tabular-nums">
              {item.value.toLocaleString()} {unit}
              {item.detail && <span className="ml-2">{item.detail}</span>}
            </span>
          </div>
          <div className="mt-1 h-1 rounded-full bg-hairline">
            <div
              className="h-full rounded-full bg-mist-faint"
              style={{ width: `${Math.max((item.value / max) * 100, 1.5)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
