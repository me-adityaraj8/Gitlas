/**
 * Loads the signed-in account and offers sign-in, sign-up and sign-out.
 * The session token itself lives in localStorage (see lib/api.ts).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import { api, getToken, onUnauthorized, setToken } from '../lib/api'
import { AuthContext } from '../lib/auth'
import type { AuthState } from '../lib/auth'
import type { OAuthProvider } from '../lib/oauth'
import type { AuthResponse, User } from '../lib/types'

// Poore app ko signed-in user deta hai. Token ho toh /api/auth/me se account laata hai;
// signIn/signUp mein token save karke purana cache saaf karta hai (doosre account ka data na
// dikhe), aur signOut ya 401 pe token bhool jaata hai.
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [token, setTokenState] = useState(getToken)

  const me = useQuery({
    queryKey: ['me', token],
    queryFn: () => api<User>('/api/auth/me'),
    enabled: token !== null,
    staleTime: Infinity,
  })

  // Login ya sign up ke baad ka common kaam: token save, purana saara cache saaf, naya user cache
  // mein, aur state update taaki app turant signed-in dikhe.
  const finish = useCallback(
    (response: AuthResponse) => {
      setToken(response.token)
      queryClient.clear() // nothing cached for a previous account survives
      queryClient.setQueryData(['me', response.token], response.user)
      setTokenState(response.token)
    },
    [queryClient],
  )

  // Email/password se /api/auth/login call karke finish chalata hai. AuthPage ka "Sign in" isi ko
  // use karta hai.
  const signIn = useCallback(
    async (email: string, password: string) => {
      const body = { email, password }
      finish(await api<AuthResponse>('/api/auth/login', { method: 'POST', body }))
    },
    [finish],
  )

  // Naya account banane ke liye /api/auth/register call karke finish chalata hai.
  const signUp = useCallback(
    async (email: string, password: string) => {
      const body = { email, password }
      finish(await api<AuthResponse>('/api/auth/register', { method: 'POST', body }))
    },
    [finish],
  )

  // GitHub ya Google se laaya one-time code API ko deta hai; aage sab kuch email sign in jaisa hi hai.
  const signInWithProvider = useCallback(
    async (provider: OAuthProvider, code: string, verifier: string) => {
      const body = { code, verifier }
      finish(await api<AuthResponse>(`/api/auth/oauth/${provider}`, { method: 'POST', body }))
    },
    [finish],
  )

  // Server pe session mitata hai (fail ho toh bhi aage badhta hai), phir token aur cache saaf karke
  // user ko signed out kar deta hai.
  const signOut = useCallback(async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    setToken(null)
    queryClient.clear()
    setTokenState(null)
  }, [queryClient])

  // When the API rejects our token (expired or revoked), forget it.
  useEffect(
    () =>
      onUnauthorized(() => {
        queryClient.clear()
        setTokenState(null)
      }),
    [queryClient],
  )

  // Browser ka Back button page ko waisa hi dikhata hai jaisa chhoda tha. Is beech sign in ya sign
  // out ho chuka ho sakta hai, isliye token phir se padhte hain, aur badla ho toh cache saaf karte hain.
  useEffect(() => {
    const update = () => {
      if (getToken() === token) return
      queryClient.clear()
      setTokenState(getToken())
    }
    window.addEventListener('pageshow', update)
    return () => window.removeEventListener('pageshow', update)
  }, [token, queryClient])

  const { refetch } = me
  const value = useMemo<AuthState>(
    () => ({
      user: token ? (me.data ?? null) : null,
      loading: token !== null && me.isPending && me.fetchStatus !== 'idle',
      error: token ? me.error : null,
      retry: () => void refetch(),
      signIn,
      signUp,
      signInWithProvider,
      signOut,
    }),
    [
      token,
      me.data,
      me.isPending,
      me.fetchStatus,
      me.error,
      refetch,
      signIn,
      signUp,
      signInWithProvider,
      signOut,
    ],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}
