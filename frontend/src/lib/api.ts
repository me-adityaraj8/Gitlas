/**
 * The one place the frontend talks to the backend.
 *
 * - In development VITE_API_URL is empty and requests go to /api on the Vite
 *   server, which proxies them to FastAPI (see vite.config.ts).
 * - In production it is empty too: Vercel serves the site and the API on one address
 *   (see vercel.json). Set it only when the API lives on another domain.
 * - The session token is sent as `Authorization: Bearer <token>`.
 */

// Without a trailing slash, so `${API_URL}/api/...` never has a double slash.
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
const TOKEN_KEY = 'gitlas.token'

export class ApiError extends Error {
  readonly status: number

  // Error ke saath HTTP status bhi rakhta hai, taaki pages 404, 409 ya 429 dekh ke alag message ya
  // UI dikha sakein.
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// localStorage se session token padhta hai. Har API request isi se Authorization header banati hai.
export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

// Login pe token localStorage mein save karta hai, logout ya expire hone pe mita deta hai. Page
// reload ke baad bhi user isi wajah se signed in rehta hai.
export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

/** Listeners are told when the API rejects our token, so the app can sign out. */
const unauthorizedListeners = new Set<() => void>()
// Ek listener register karta hai jo tab chalega jab API token reject kare (401). AuthProvider isse
// user ko turant sign out kar deta hai. Lautaya gaya function listener hatane ke liye hai.
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener)
  return () => unauthorizedListeners.delete(listener)
}

type ValidationIssue = { loc?: unknown[]; msg?: string }

// FastAPI ke error body ({"detail": ...}) se padhne layak message nikaalta hai, validation errors
// mein field ka naam bhi. User ko "Request failed" ki jagah asli wajah dikhti hai.
/** FastAPI errors look like {"detail": "text"} or {"detail": [{loc, msg}, ...]}. */
function errorMessage(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as ValidationIssue
    const field = first.loc?.filter((part) => part !== 'body').join('.')
    return field ? `${field}: ${first.msg ?? 'invalid value'}` : (first.msg ?? 'Invalid request')
  }
  if (status >= 500) return 'The server ran into a problem. Try again in a moment.'
  return `Request failed (${status})`
}

// Frontend se backend ki har request isi se jaati hai (fetch ka wrapper): token lagata hai, JSON
// bhejta/padhta hai, aur error ko ApiError mein badalta hai. 401 aaye toh token hata ke sign out
// karwa deta hai.
export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, 'Could not reach Gitlas. Check your connection and try again.')
  }

  if (response.status === 204) return undefined as T

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && token) {
      setToken(null)
      unauthorizedListeners.forEach((listener) => listener())
    }
    throw new ApiError(response.status, errorMessage(body, response.status))
  }
  return body as T
}

// Kuch bhi throw hua ho, use aisa sentence banata hai jo UI mein dikhaya ja sake.
/** Turn anything thrown into a sentence a person can act on. */
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Something went wrong. Try again.'
}

// Batata hai ki fail hui GET request dobara bhejni hai ya nahi. Free server so jaata hai aur jaagne
// mein kuch second leta hai, tab tak browser ko koi jawab nahi milta; user ko error dikhane ke
// bajaye hum ruk ke phir poochte hain.
/** Should a failed query be sent again? No answer at all usually means the server is waking
 * up, so keep trying for about 15 seconds; other server errors get one more try. */
export function shouldRetry(failures: number, error: unknown): boolean {
  if (!(error instanceof ApiError)) return failures < 1
  if (error.status === 0) return failures < 4
  return error.status >= 500 && failures < 1
}
