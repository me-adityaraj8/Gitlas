import { useState } from 'react'

import { errorText } from '../lib/api'
import { prepareGitHubSignIn } from '../lib/githubSignIn'
import { useHealth } from '../lib/queries'
import { Button, Notice, Spinner } from './ui'

// "Continue with GitHub" button, neeche "or" ki line ke saath. Server pe GitHub ka OAuth app set na
// ho toh kuch bhi nahi dikhata, taaki aisa button na mile jo kaam hi nahi karta.
export function GitHubButton({ next }: { next: string }) {
  const health = useHealth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!health.data?.github_sign_in) return null

  // Link taiyaar karke poore page ko GitHub pe le jaata hai. Fail ho toh yahin error dikhata hai.
  async function start() {
    setBusy(true)
    setError(null)
    try {
      window.location.assign(await prepareGitHubSignIn(next))
    } catch (caught) {
      setError(errorText(caught))
      setBusy(false)
    }
  }

  return (
    <div className="mt-8 space-y-5">
      <Button onClick={() => void start()} disabled={busy} className="h-10 w-full">
        {busy ? <Spinner /> : <GitHubMark />}
        Continue with GitHub
      </Button>
      {error && <Notice tone="error">{error}</Notice>}
      <p className="flex items-center gap-3 text-[13px] text-ink-faint before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        or use your email
      </p>
    </div>
  )
}

// GitHub ka logo. Icon library brand logos nahi deti, isliye SVG yahin hai.
function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  )
}
