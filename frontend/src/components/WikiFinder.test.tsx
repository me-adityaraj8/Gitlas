import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { mockApi } from '../test/mockApi'
import { RecentWikis, WikiFinder } from './WikiFinder'

function renderFinder() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <>
            <WikiFinder />
            <RecentWikis />
          </>
        ),
      },
      { path: '/:owner/:repo', element: <p>Public wiki</p> },
    ],
    { initialEntries: ['/'] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

const RECENT = [
  {
    owner: 'expressjs',
    name: 'express',
    full_name: 'expressjs/express',
    description: 'Fast, unopinionated, minimalist web framework for node.',
    stars: 69768,
    pages: 11,
    finished_at: '2026-12-19T10:04:00Z',
  },
]

describe('WikiFinder', () => {
  it('opens the wiki of a pasted GitHub link', async () => {
    mockApi({ 'GET /api/wikis': [] })
    const router = renderFinder()

    await userEvent.type(screen.getByLabelText('GitHub repository'), 'https://github.com/pallets/flask/tree/main')
    await userEvent.click(screen.getByRole('button', { name: 'Open the wiki' }))

    expect(router.state.location.pathname).toBe('/pallets/flask')
  })

  it('explains what it expects when the text is not a repository', async () => {
    mockApi({ 'GET /api/wikis': [] })
    const router = renderFinder()

    await userEvent.type(screen.getByLabelText('GitHub repository'), 'flask')
    await userEvent.click(screen.getByRole('button', { name: 'Open the wiki' }))

    expect(screen.getByText(/doesn.t look like a GitHub repository/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
  })

  it('lists recently written wikis', async () => {
    mockApi({ 'GET /api/wikis': RECENT })
    renderFinder()

    const card = await screen.findByRole('link', { name: /expressjs \/ express/ })
    expect(card).toHaveAttribute('href', '/expressjs/express')
    expect(card).toHaveTextContent('11 pages')
  })
})
