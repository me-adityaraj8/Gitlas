import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'

import { ContourArt } from '../components/ContourArt'
import { Wordmark } from '../components/Logo'
import { OAuthButtons } from '../components/OAuthButtons'
import { Button, Notice, Spinner } from '../components/ui'
import { errorText } from '../lib/api'
import { safeNextPath, useAuth } from '../lib/auth'
import { inputClass } from '../lib/styles'

// Sign in aur sign up dono ka ek hi page (`mode` se farak). User pehle se signed in ho toh `next`
// wale page pe bhej deta hai, jo safeNextPath se sirf isi site ka hota hai.
export function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const { user, signIn, signUp } = useAuth()
  const [params] = useSearchParams()
  const next = safeNextPath(params.get('next'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const isSignIn = mode === 'sign-in'

  // Signing in updates `user`, which re-renders this page into a redirect.
  if (user) return <Navigate to={next} replace />

  // Form submit pe signIn ya signUp chalata hai. Kaamyaab hone pe `user` badalta hai aur page khud
  // redirect ho jaata hai; fail ho toh error dikhata hai aur button phir se chalu.
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await (isSignIn ? signIn : signUp)(email.trim(), password)
    } catch (caught) {
      setError(errorText(caught))
      setBusy(false)
    }
  }

  const otherMode = isSignIn ? '/sign-up' : '/sign-in'
  const keepNext = params.get('next') ? `?next=${encodeURIComponent(next)}` : ''

  return (
    <div className="relative grid min-h-dvh place-items-center px-6 py-12">
      <ContourArt />
      <div className="relative w-full max-w-md rounded-2xl border border-line bg-canvas p-6 shadow-[0_24px_60px_-30px_rgb(7_23_27/0.35)] sm:p-10">
        <Link to="/" aria-label="Gitlas home">
          <Wordmark />
        </Link>
        <h1 className="mt-8 text-2xl">{isSignIn ? 'Sign in' : 'Create your account'}</h1>
        <p className="mt-2 text-[15px] text-ink-muted">
          {isSignIn
            ? 'Pick up where you left off with your repositories.'
            : 'Your repositories, conversations and notes stay private to your account.'}
        </p>

        <OAuthButtons next={next} />
        <form onSubmit={submit} className="mt-5 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-sm font-medium">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={inputClass}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-sm font-medium">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={isSignIn ? undefined : 8}
              maxLength={128}
              autoComplete={isSignIn ? 'current-password' : 'new-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
              aria-describedby={isSignIn ? undefined : 'password-hint'}
            />
            {!isSignIn && (
              <p id="password-hint" className="text-[13px] text-ink-faint">
                At least 8 characters.
              </p>
            )}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" variant="primary" disabled={busy} className="h-10 w-full">
            {busy && <Spinner />}
            {isSignIn ? 'Sign in' : 'Create account'}
          </Button>
        </form>

        <p className="mt-6 text-sm text-ink-muted">
          {isSignIn ? 'New to Gitlas? ' : 'Already have an account? '}
          <Link to={`${otherMode}${keepNext}`} className="text-ink underline underline-offset-2">
            {isSignIn ? 'Create an account' : 'Sign in'}
          </Link>
        </p>
      </div>
    </div>
  )
}
