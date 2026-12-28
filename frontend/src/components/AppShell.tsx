/** The frame around every signed-in page: top bar, command palette shortcut, account, MCP button. */
import { LogOut, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { useAuth } from '../lib/auth'
import { CommandPalette } from './CommandPalette'
import { ConnectMcp } from './ConnectMcp'
import { Wordmark } from './Logo'
import { ThemeToggle } from './ThemeToggle'
import { Button, Kbd } from './ui'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

// Har signed-in page ka frame: upar ki bar (logo, "Go to a file" search, email, sign out) aur
// command palette, aur neeche right pe MCP ka button. Pages iske andar `children` ki jagah dikhte hain.
export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth()
  const [paletteOpen, setPaletteOpen] = useState(false)

  // Cmd+K (or Ctrl+K) opens the palette from anywhere.
  useEffect(() => {
    // Cmd+K ya Ctrl+K dabane pe command palette khulta ya band hota hai, app mein kahin se bhi.
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 flex h-12 items-center gap-4 border-b border-line bg-canvas/85 px-4 backdrop-blur">
        <Link to="/repos" className="shrink-0 rounded-md" aria-label="Gitlas, all repositories">
          <Wordmark />
        </Link>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex h-8 w-full max-w-72 min-w-0 items-center gap-2 rounded-md border border-line bg-panel px-2.5 text-sm text-ink-faint transition-colors hover:border-line-strong hover:text-ink-muted"
        >
          <Search className="size-3.5" aria-hidden="true" />
          <span className="flex-1 truncate text-left">Go to a file or page</span>
          <span className="hidden sm:inline">
            <Kbd>{IS_MAC ? '⌘K' : 'Ctrl K'}</Kbd>
          </span>
        </button>
        <div className="ml-auto flex items-center gap-1">
          <span className="hidden max-w-56 truncate text-[13px] text-ink-muted md:inline">
            {user?.email}
          </span>
          <ThemeToggle />
          <Button variant="ghost" onClick={() => void signOut()} title="Sign out" className="px-2.5">
            <LogOut className="size-4" aria-hidden="true" />
            <span className="sr-only">Sign out</span>
          </Button>
        </div>
      </header>
      <main>{children}</main>
      <ConnectMcp />
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  )
}
