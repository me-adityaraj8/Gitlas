import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'

import { ButtonLink, Notice, PageLoader } from '../components/ui'
import { errorText } from '../lib/api'
import { safeNextPath, useAuth } from '../lib/auth'
import { PROVIDER_LABELS, readOAuthReturn } from '../lib/oauth'
import type { OAuthProvider } from '../lib/oauth'

// /sign-in/github aur /sign-in/google: provider user ko yahin wapas bhejta hai. Code ko session mein
// badal ke user ko us page pe le jaata hai jahan woh jaana chahta tha. `started` isliye hai kyunki
// code ek hi baar chalta hai aur React development mein effect do baar chalata hai.
export function OAuthReturn({ provider }: { provider: OAuthProvider }) {
  const { user, loading, signInWithProvider } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    // Wapas aaye URL ko check karke sign in poora karta hai; koi bhi dikkat page pe dikhti hai.
    async function finish() {
      try {
        const { code, verifier, next } = readOAuthReturn(provider, params)
        await signInWithProvider(provider, code, verifier)
        navigate(safeNextPath(next), { replace: true })
      } catch (caught) {
        setError(errorText(caught))
      }
    }
    void finish()
  }, [provider, params, signInWithProvider, navigate])

  // After signing in, the browser's Back button can lead here again, with a link that was used.
  if (error && user) return <Navigate to="/repos" replace />

  return (
    <div className="grid min-h-dvh place-items-center px-6">
      {error && !loading ? (
        <div className="w-full max-w-md space-y-4">
          <Notice tone="error">{error}</Notice>
          <ButtonLink to="/sign-in">Back to sign in</ButtonLink>
        </div>
      ) : (
        <PageLoader label={`Signing you in with ${PROVIDER_LABELS[provider]}`} />
      )}
    </div>
  )
}
