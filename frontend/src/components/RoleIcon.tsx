/** A small icon for the part a file plays. Colour is kept for folders, so roles use shape. */
import { BookOpen, Component, FileCode, FlaskConical, Route, Settings2 } from 'lucide-react'

import type { FileRole } from '../lib/types'

const ICONS = {
  routes: Route,
  components: Component,
  library: FileCode,
  config: Settings2,
  tests: FlaskConical,
  examples: BookOpen,
} satisfies Record<FileRole, unknown>

// File ka kaam (test, component, config...) ek chhote icon se dikhata hai. Rang folder batata hai,
// isliye role ke liye aakaar use kiya hai; dono ek saath padhe ja sakte hain.
export function RoleIcon({ role, className = 'size-3.5' }: { role: FileRole; className?: string }) {
  const Icon = ICONS[role]
  return <Icon className={`shrink-0 ${className}`} aria-hidden="true" />
}
