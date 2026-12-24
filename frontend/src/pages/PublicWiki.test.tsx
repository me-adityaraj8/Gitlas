import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { AuthContext } from '../lib/auth'
import type { AuthState } from '../lib/auth'
import { WIKI } from '../test/fixtures'
import { mockApi } from '../test/mockApi'
import { PublicWiki } from './PublicWiki'

const SIGNED_OUT: AuthState = {
  user: null,
  loading: false,
  error: null,
  retry: () => {},
  signIn: async () => {},
  signInWithProvider: async () => {},
  signUp: async () => {},
  signOut: async () => {},
}

function renderPublicWiki(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/:owner/:repo/:slug?', element: <PublicWiki /> },
      { path: '/repos/new', element: <p>Add a repository</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={SIGNED_OUT}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return router
}

describe('PublicWiki', () => {
  it('shows a wiki to anyone and switches pages without another request', async () => {
    const calls = mockApi({ 'GET /api/wikis/octo/shop': WIKI })
    const router = renderPublicWiki('/octo/shop')

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    // Citations open GitHub at the commit the wiki was written from.
    expect(screen.getByRole('link', { name: 'main.py:3–9' })).toHaveAttribute(
      'href',
      `https://github.com/octo/shop/blob/${WIKI.commit_sha}/app/main.py#L3-L9`,
    )
    const toc = screen.getByRole('navigation', { name: 'On this page' })
    expect(within(toc).getByRole('link', { name: 'How it starts' })).toHaveAttribute(
      'href',
      '/octo/shop#section-how-it-starts',
    )
    expect(document.getElementById('section-how-it-starts')).toHaveTextContent('How it starts')

    const pages = screen.getByRole('navigation', { name: 'Wiki pages' })
    await userEvent.click(within(pages).getByRole('link', { name: /Authentication/ }))

    expect(screen.getByRole('heading', { level: 1, name: 'Authentication' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/octo/shop/authentication')
    expect(calls).toHaveLength(1) // the first response held every page
  })

  it('says when a page could not be written', async () => {
    mockApi({ 'GET /api/wikis/octo/shop': WIKI })
    renderPublicWiki('/octo/shop/web-client')

    expect(await screen.findByText(/couldn.t write this page/)).toBeInTheDocument()
    const pages = screen.getByRole('navigation', { name: 'Wiki pages' })
    expect(within(pages).getByText('(not written)')).toBeInTheDocument()
  })

  it('sends an unknown page to the first page', async () => {
    mockApi({ 'GET /api/wikis/octo/shop': WIKI })
    const router = renderPublicWiki('/octo/shop/no-such-page')

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/octo/shop')
  })

  it('offers to index a repository that has no shared wiki', async () => {
    mockApi({
      'GET /api/wikis/octo/empty': () => ({
        status: 404,
        body: { detail: "There's no shared wiki for octo/empty." },
      }),
    })
    renderPublicWiki('/octo/empty')

    expect(
      await screen.findByRole('heading', { name: 'There’s no shared wiki for octo/empty' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Index octo/empty' })).toHaveAttribute(
      'href',
      '/repos/new?url=https%3A%2F%2Fgithub.com%2Focto%2Fempty',
    )
  })
})
