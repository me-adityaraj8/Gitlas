import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO, WIKI } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { Wiki } from './Wiki'

const HEALTH = { status: 'ok', database: 'up', semantic_search: true, assistant: true }
const NOT_FOUND = () => ({ status: 404, body: { detail: 'This repository has no wiki yet.' } })

function renderWiki(path = '/repos/1/wiki') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={REPO} />,
        children: [{ path: 'wiki/:slug?', element: <Wiki /> }],
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('Wiki tab', () => {
  it('writes the wiki on request and shows it being planned', async () => {
    let started = false
    const planning = { ...WIKI, status: 'planning', pages: [], finished_at: null }
    const calls = mockApi({
      'GET /api/health': HEALTH,
      'GET /api/repositories/1/wiki': () => (started ? { body: planning } : NOT_FOUND()),
      'POST /api/repositories/1/wiki': () => {
        started = true
        return { status: 202, body: planning }
      },
    })
    renderWiki()

    await userEvent.click(await screen.findByRole('button', { name: 'Write the wiki' }))

    expect(
      await screen.findByText('Reading the repository and planning the pages.'),
    ).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST')).toBe(true)
  })

  it('shows progress while pages are written', async () => {
    const writing = {
      ...WIKI,
      status: 'writing',
      finished_at: null,
      pages: [WIKI.pages[0], { ...WIKI.pages[1], status: 'pending', content: '', citations: [] }],
    }
    mockApi({ 'GET /api/health': HEALTH, 'GET /api/repositories/1/wiki': writing })
    renderWiki('/repos/1/wiki/authentication')

    expect(await screen.findByText('Writing the pages: 1 of 2 done.')).toBeInTheDocument()
    expect(screen.getByText('This page is being written.')).toBeInTheDocument()
    const pages = screen.getByRole('navigation', { name: 'Wiki pages' })
    expect(within(pages).getByText('(being written)')).toBeInTheDocument()
  })

  it('links citations to the file explorer and shares the public page', async () => {
    mockApi({ 'GET /api/health': HEALTH, 'GET /api/repositories/1/wiki': WIKI })
    renderWiki()

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'main.py:3–9' })).toHaveAttribute(
      'href',
      '/repos/1/files?path=app%2Fmain.py&lines=3-9',
    )
    expect(screen.getByRole('link', { name: /Public page/ })).toHaveAttribute('href', '/octo/shop')
    expect(screen.getByRole('button', { name: 'Copy public link' })).toBeInTheDocument()
    // One page failed, so writing just that page is offered.
    expect(screen.getByText(/One page couldn.t be written/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write the missing page' })).toBeInTheDocument()
  })
})
