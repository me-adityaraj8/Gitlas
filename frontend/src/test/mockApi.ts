/**
 * Replace fetch with canned API responses for one test.
 * Routes are keyed by "METHOD /path" (no query string). A route is either the
 * JSON body to return with 200, or a function returning {status, body}.
 */
import { vi } from 'vitest'

type Request = { method: string; url: URL; body: unknown }
type Reply = { status?: number; body?: unknown }
type Route = ((request: Request) => Reply) | object | string | null

export type ApiCall = { method: string; path: string; body: unknown }

export function mockApi(routes: Record<string, Route>): ApiCall[] {
  const calls: ApiCall[] = []
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: url.pathname + url.search, body })

    const route = routes[`${method} ${url.pathname}`]
    if (route === undefined) {
      return new Response(JSON.stringify({ detail: `No mock for ${method} ${url.pathname}` }), {
        status: 404,
      })
    }
    const reply: Reply = typeof route === 'function' ? route({ method, url, body }) : { body: route }
    const status = reply.status ?? 200
    return new Response(status === 204 ? null : JSON.stringify(reply.body ?? null), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return calls
}
