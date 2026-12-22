/**
 * The browser's half of "Continue with GitHub" and "Continue with Google".
 *
 * Leaving for the provider unloads the app, so what we need on the way back (the
 * two random values from the API, and the page to open) waits in sessionStorage,
 * which only this tab can read. See backend/app/oauth.py for the whole flow.
 */
import { api } from './api'

export type OAuthProvider = 'github' | 'google'
export const PROVIDER_LABELS: Record<OAuthProvider, string> = { github: 'GitHub', google: 'Google' }

const STORAGE_KEY = 'gitlas.oauth'

type Waiting = { provider: OAuthProvider; state: string; verifier: string; next: string }

// Provider pe jaane ki taiyaari: API se link leta hai, state aur verifier sambhal ke rakhta hai, aur
// link lautata hai. Page badalna component ka kaam hai.
export async function prepareOAuth(provider: OAuthProvider, next: string): Promise<string> {
  const start = await api<{ url: string; state: string; verifier: string }>(
    `/api/auth/oauth/${provider}`,
  )
  const waiting: Waiting = { provider, state: start.state, verifier: start.verifier, next }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(waiting))
  return start.url
}

// Provider se wapas aane pe URL check karta hai. Provider aur state match hona zaroori hai, warna ho
// sakta hai yeh sign in kisi aur site ne shuru kiya ho. Rakhi hui values ek hi baar chalti hain.
/** The one-time code, its verifier and the page to open next. Throws when anything is off. */
export function readOAuthReturn(
  provider: OAuthProvider,
  params: URLSearchParams,
): { code: string; verifier: string; next: string } {
  const label = PROVIDER_LABELS[provider]
  const saved = sessionStorage.getItem(STORAGE_KEY)
  sessionStorage.removeItem(STORAGE_KEY)
  if (params.get('error') === 'access_denied') throw new Error(`${label} sign-in was cancelled.`)

  const waiting = saved ? (JSON.parse(saved) as Waiting) : null
  const code = params.get('code')
  if (!waiting || !code || waiting.provider !== provider || params.get('state') !== waiting.state) {
    throw new Error(`This ${label} sign-in link has expired. Start again from the sign-in page.`)
  }
  return { code, verifier: waiting.verifier, next: waiting.next }
}
