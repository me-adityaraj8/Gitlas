/** Who is signed in. The provider lives in components/AuthProvider.tsx. */
import { createContext, useContext } from 'react'
import type { User } from './types'

export type AuthState = {
  user: User | null
  loading: boolean
  /** Set when we have a token but couldn't load the account (for example, the API is down). */
  error: unknown
  retry: () => void
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

/** Only follow `next` links that stay on this site, so a crafted link can't redirect elsewhere. */
export function safeNextPath(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/repos'
}
