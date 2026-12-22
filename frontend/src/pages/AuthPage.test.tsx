import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../components/AuthProvider'
import { mockApi } from '../test/mockApi'
import { AuthPage } from './AuthPage'

function renderSignIn(path = '/sign-in') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <AuthPage mode="sign-in" /> },
      { path: '/repos', element: <p>Dashboard</p> },
      { path: '/repos/:id', element: <p>Repository page</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return router
}

async function fillAndSubmit() {
  await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

afterEach(() => vi.unstubAllGlobals())

describe('AuthPage', () => {
  it('signs in, keeps the session token and opens the dashboard', async () => {
    const calls = mockApi({
      'POST /api/auth/login': {
        token: 'session-token',
        user: { id: 1, email: 'ada@example.com', created_at: '2026-12-19T10:00:00Z' },
      },
    })
    renderSignIn()
    await fillAndSubmit()

    expect(await screen.findByText('Dashboard')).toBeInTheDocument()
    expect(localStorage.getItem('gitlas.token')).toBe('session-token')
    const login = calls.find((call) => call.method === 'POST')
    expect(login?.body).toEqual({ email: 'ada@example.com', password: 'correct horse battery' })
  })

  it('returns to the page that asked for sign-in', async () => {
    mockApi({
      'POST /api/auth/login': {
        token: 'session-token',
        user: { id: 1, email: 'ada@example.com', created_at: '2026-12-19T10:00:00Z' },
      },
    })
    renderSignIn('/sign-in?next=%2Frepos%2F4')
    await fillAndSubmit()
    expect(await screen.findByText('Repository page')).toBeInTheDocument()
  })

  it('shows the error from the API and stays on the form', async () => {
    mockApi({
      'POST /api/auth/login': () => ({
        status: 401,
        body: { detail: 'Email or password is incorrect.' },
      }),
    })
    renderSignIn()
    await fillAndSubmit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    expect(localStorage.getItem('gitlas.token')).toBeNull()
  })
})
