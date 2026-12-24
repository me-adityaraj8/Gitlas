import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../components/AuthProvider'
import { prepareOAuth } from '../lib/oauth'
import { mockApi } from '../test/mockApi'
import { AuthPage } from './AuthPage'
import { OAuthReturn } from './OAuthReturn'

const START = { url: 'https://provider.example/authorize', state: 'abc', verifier: 'secret-verifier' }
const SESSION = {
  token: 'session-token',
  user: { id: 1, email: 'ada@example.com', created_at: '2026-12-22T10:00:00Z' },
}

function apiRoutes(signInWith: string[] = ['github', 'google']) {
  return {
    'GET /api/health': {
      status: 'ok',
      database: 'up',
      semantic_search: false,
      assistant: false,
      sign_in_with: signInWith,
    },
    'GET /api/auth/me': SESSION.user,
    'GET /api/auth/oauth/github': START,
    'GET /api/auth/oauth/google': START,
    'POST /api/auth/oauth/github': SESSION,
    'POST /api/auth/oauth/google': SESSION,
  }
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <AuthPage mode="sign-in" /> },
      { path: '/sign-in/github', element: <OAuthReturn provider="github" /> },
      { path: '/sign-in/google', element: <OAuthReturn provider="google" /> },
      { path: '/repos', element: <p>Your repositories</p> },
      { path: '/repos/:id', element: <p>Repository page</p> },
    ],
    { initialEntries: [path] },
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

describe('sign-in with GitHub or Google', () => {
  it('offers only the providers the server supports', async () => {
    mockApi(apiRoutes(['google']))
    renderAt('/sign-in')
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continue with GitHub' })).not.toBeInTheDocument()
  })

  it('shows only the email form when none is set up', async () => {
    const calls = mockApi(apiRoutes([]))
    renderAt('/sign-in')
    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0))
    expect(screen.queryByText('or use your email')).not.toBeInTheDocument()
  })

  it.each(['github', 'google'] as const)(
    'finishes once with %s and opens the page that asked for sign-in',
    async (provider) => {
      const calls = mockApi(apiRoutes())
      expect(await prepareOAuth(provider, '/repos/4')).toBe(START.url)
      renderAt(`/sign-in/${provider}?code=one-time&state=abc`)

      expect(await screen.findByText('Repository page')).toBeInTheDocument()
      expect(localStorage.getItem('gitlas.token')).toBe('session-token')
      const posts = calls.filter((call) => call.method === 'POST')
      expect(posts.map((call) => call.body)).toEqual([
        { code: 'one-time', verifier: 'secret-verifier' },
      ])
    },
  )

  it.each([
    ['another state', '/sign-in/github?code=one-time&state=someone-elses'],
    ['another provider', '/sign-in/google?code=one-time&state=abc'],
  ])('refuses a return with %s, without calling the API', async (_name, path) => {
    const calls = mockApi(apiRoutes())
    await prepareOAuth('github', '/repos/4')
    renderAt(path)

    expect(await screen.findByRole('alert')).toHaveTextContent('expired')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('works again after going back from the provider with the browser', async () => {
    mockApi(apiRoutes())
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    renderAt('/sign-in')

    const button = await screen.findByRole('button', { name: 'Continue with GitHub' })
    await userEvent.click(button)
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(START.url))
    expect(button).toBeDisabled()

    fireEvent(window, new Event('pageshow')) // the browser shows the page exactly as it was left
    expect(button).toBeEnabled()
  })

  it('goes on when Back leads someone who is signed in to a used link', async () => {
    const calls = mockApi(apiRoutes())
    localStorage.setItem('gitlas.token', 'session-token')
    renderAt('/sign-in/github?code=used&state=old')

    expect(await screen.findByText('Your repositories')).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('goes on when Back shows the sign-in form as it was before signing in', async () => {
    mockApi(apiRoutes())
    renderAt('/sign-in')
    await screen.findByRole('button', { name: 'Continue with GitHub' })

    localStorage.setItem('gitlas.token', 'session-token') // signed in on a later page
    fireEvent(window, new Event('pageshow'))
    expect(await screen.findByText('Your repositories')).toBeInTheDocument()
  })

  it('says so when the person cancels', async () => {
    mockApi(apiRoutes())
    await prepareOAuth('google', '/repos/4')
    renderAt('/sign-in/google?error=access_denied&state=abc')
    expect(await screen.findByRole('alert')).toHaveTextContent('Google sign-in was cancelled')
  })
})
