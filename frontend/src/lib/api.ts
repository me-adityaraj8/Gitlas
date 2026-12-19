/**
 * The one place the frontend talks to the backend.
 *
 * - In development VITE_API_URL is empty and requests go to /api on the Vite
 *   server, which proxies them to FastAPI (see vite.config.ts).
 * - In production VITE_API_URL is the API's public URL.
 * - The session token is sent as `Authorization: Bearer <token>`.
 */

// Without a trailing slash, so `${API_URL}/api/...` never has a double slash.
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
const TOKEN_KEY = 'readtherepo.token'

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

/** Listeners are told when the API rejects our token, so the app can sign out. */
const unauthorizedListeners = new Set<() => void>()
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener)
  return () => unauthorizedListeners.delete(listener)
}

type ValidationIssue = { loc?: unknown[]; msg?: string }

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
    throw new ApiError(0, 'Could not reach the ReadTheRepo API. Check that the backend is running.')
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

/** Turn anything thrown into a sentence a person can act on. */
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Something went wrong. Try again.'
}
