import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../lib/auth'
import { mockApi } from '../test/mockApi'
import { AuthProvider } from './AuthProvider'

function Account() {
  const { user } = useAuth()
  return <p>{user ? user.email : 'Signed out'}</p>
}

afterEach(() => vi.unstubAllGlobals())

describe('AuthProvider', () => {
  it('forgets the account when Back shows a page from before signing out', async () => {
    mockApi({
      'GET /api/auth/me': { id: 1, email: 'ada@example.com', created_at: '2026-12-22T10:00:00Z' },
    })
    localStorage.setItem('gitlas.token', 'session-token')
    const client = new QueryClient()
    client.setQueryData(['repositories'], ['a private list'])
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Account />
        </AuthProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('ada@example.com')).toBeInTheDocument()

    localStorage.removeItem('gitlas.token') // signed out on a later page
    fireEvent(window, new Event('pageshow'))
    expect(await screen.findByText('Signed out')).toBeInTheDocument()
    expect(client.getQueryData(['repositories'])).toBeUndefined()
  })
})
