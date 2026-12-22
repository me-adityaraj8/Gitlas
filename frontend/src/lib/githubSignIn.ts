/**
 * The browser's half of "Continue with GitHub".
 *
 * Leaving for GitHub unloads the app, so what we need on the way back (the two
 * random values from the API, and the page to open) waits in sessionStorage,
 * which only this tab can read. See backend/app/github_oauth.py for the whole flow.
 */
import { api } from './api'

const STORAGE_KEY = 'gitlas.github'

type Waiting = { state: string; verifier: string; next: string }

// GitHub pe jaane ki taiyaari: API se link leta hai, state aur verifier sambhal ke rakhta hai, aur
// link lautata hai. Page badalna component ka kaam hai.
export async function prepareGitHubSignIn(next: string): Promise<string> {
  const start = await api<{ url: string; state: string; verifier: string }>('/api/auth/github')
  const waiting: Waiting = { state: start.state, verifier: start.verifier, next }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(waiting))
  return start.url
}

// GitHub se wapas aane pe URL check karta hai. State match hona zaroori hai, warna ho sakta hai yeh
// sign in kisi aur site ne shuru kiya ho. Rakhi hui values ek hi baar chalti hain.
/** The one-time code, its verifier and the page to open next. Throws when anything is off. */
export function readGitHubReturn(params: URLSearchParams): {
  code: string
  verifier: string
  next: string
} {
  const saved = sessionStorage.getItem(STORAGE_KEY)
  sessionStorage.removeItem(STORAGE_KEY)
  if (params.get('error') === 'access_denied') throw new Error('GitHub sign-in was cancelled.')

  const waiting = saved ? (JSON.parse(saved) as Waiting) : null
  const code = params.get('code')
  if (!waiting || !code || params.get('state') !== waiting.state) {
    throw new Error('This GitHub sign-in link has expired. Start again from the sign-in page.')
  }
  return { code, verifier: waiting.verifier, next: waiting.next }
}
