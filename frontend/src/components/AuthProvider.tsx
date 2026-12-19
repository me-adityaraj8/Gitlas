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
import type { AuthResponse, User } from '../lib/types'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [token, setTokenState] = useState(getToken)

  const me = useQuery({
    queryKey: ['me', token],
    queryFn: () => api<User>('/api/auth/me'),
    enabled: token !== null,
    retry: false,
    staleTime: Infinity,
  })

  const finish = useCallback(
    (response: AuthResponse) => {
      setToken(response.token)
      queryClient.clear() // nothing cached for a previous account survives
      queryClient.setQueryData(['me', response.token], response.user)
      setTokenState(response.token)
    },
    [queryClient],
  )

  const signIn = useCallback(
    async (email: string, password: string) => {
      const body = { email, password }
      finish(await api<AuthResponse>('/api/auth/login', { method: 'POST', body }))
    },
    [finish],
  )

  const signUp = useCallback(
    async (email: string, password: string) => {
      const body = { email, password }
      finish(await api<AuthResponse>('/api/auth/register', { method: 'POST', body }))
    },
    [finish],
  )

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

  const { refetch } = me
  const value = useMemo<AuthState>(
    () => ({
      user: token ? (me.data ?? null) : null,
      loading: token !== null && me.isPending && me.fetchStatus !== 'idle',
      error: token ? me.error : null,
      retry: () => void refetch(),
      signIn,
      signUp,
      signOut,
    }),
    [token, me.data, me.isPending, me.fetchStatus, me.error, refetch, signIn, signUp, signOut],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}
