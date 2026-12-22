import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../components/AuthProvider'
import { prepareGitHubSignIn } from '../lib/githubSignIn'
import { mockApi } from '../test/mockApi'
import { AuthPage } from './AuthPage'
import { GitHubReturn } from './GitHubReturn'

const START = { url: 'https://github.com/login/oauth/authorize?state=abc', state: 'abc', verifier: 'secret-verifier' }

function apiRoutes(githubSignIn = true) {
  return {
    'GET /api/health': {
      status: 'ok',
      database: 'up',
      semantic_search: false,
      assistant: false,
      github_sign_in: githubSignIn,
    },
    'GET /api/auth/github': START,
    'POST /api/auth/github': {
      token: 'session-token',
      user: { id: 1, email: 'ada@example.com', created_at: '2026-12-22T10:00:00Z' },
    },
  }
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <AuthPage mode="sign-in" /> },
      { path: '/sign-in/github', element: <GitHubReturn /> },
      { path: '/repos', element: <p>Dashboard</p> },
      { path: '/repos/:id', element: <p>Repository page</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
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

describe('sign-in with GitHub', () => {
  it('offers the button only when the server supports it', async () => {
    mockApi(apiRoutes())
    renderAt('/sign-in')
    expect(await screen.findByRole('button', { name: 'Continue with GitHub' })).toBeInTheDocument()
  })

  it('hides the button when it is not set up', async () => {
    const calls = mockApi(apiRoutes(false))
    renderAt('/sign-in')
    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: 'Continue with GitHub' })).not.toBeInTheDocument()
  })

  it('finishes once and opens the page that asked for sign-in', async () => {
    const calls = mockApi(apiRoutes())
    expect(await prepareGitHubSignIn('/repos/4')).toBe(START.url)
    renderAt('/sign-in/github?code=one-time&state=abc')

    expect(await screen.findByText('Repository page')).toBeInTheDocument()
    expect(localStorage.getItem('gitlas.token')).toBe('session-token')
    const posts = calls.filter((call) => call.method === 'POST')
    expect(posts.map((call) => call.body)).toEqual([{ code: 'one-time', verifier: 'secret-verifier' }])
  })

  it('refuses a return it did not start, without calling the API', async () => {
    const calls = mockApi(apiRoutes())
    await prepareGitHubSignIn('/repos')
    renderAt('/sign-in/github?code=one-time&state=someone-elses')

    expect(await screen.findByRole('alert')).toHaveTextContent('expired')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('says so when the person cancels on GitHub', async () => {
    mockApi(apiRoutes())
    await prepareGitHubSignIn('/repos')
    renderAt('/sign-in/github?error=access_denied&state=abc')
    expect(await screen.findByRole('alert')).toHaveTextContent('cancelled')
  })
})
