import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { FirstIssues } from './FirstIssues'

const GRAPH = {
  commit_sha: REPO.commit_sha,
  files: [
    { path: 'app/main.py', role: 'library', imports: ['app/orders.py'] },
    { path: 'app/orders.py', role: 'library', imports: [] },
    { path: 'tests/test_orders.py', role: 'tests', imports: ['app/orders.py'] },
  ],
}
const ISSUE = {
  number: 12,
  title: 'Orders are listed twice',
  author: 'ada',
  html_url: 'https://github.com/octo/shop/issues/12',
  labels: ['good first issue'],
  comments: 1,
  created_at: '2026-12-20T10:00:00Z',
  files: [{ path: 'app/orders.py', reason: 'the title says orders' }],
}

function renderPage(reply: object) {
  mockApi({ 'GET /api/repositories/1/graph': GRAPH, 'GET /api/repositories/1/first-issues': reply })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={REPO} />,
        children: [{ path: 'first-issues', element: <FirstIssues /> }],
      },
    ],
    { initialEntries: ['/repos/1/first-issues'] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('First issues tab', () => {
  it('shows each issue at its depth, with the file it is about and why', async () => {
    renderPage({ for_beginners: true, issues: [ISSUE, { ...ISSUE, number: 13, title: 'Add a logo', files: [] }] })

    const shallow = await screen.findByRole('region', { name: 'Shallow water' })
    expect(within(shallow).getByRole('link', { name: /Orders are listed twice/ })).toHaveAttribute('href', ISSUE.html_url)
    expect(within(shallow).getByText('the title says orders')).toBeInTheDocument()
    expect(within(shallow).getByText(/1 test reaches them/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Not measured' })).getByText(/Add a logo/)).toBeInTheDocument()
  })

  it('says when the issues are not meant for beginners', async () => {
    renderPage({ for_beginners: false, issues: [ISSUE] })
    expect(await screen.findByText(/no open issue marked for beginners/)).toBeInTheDocument()
  })

  it.each([
    ['there are none', { for_beginners: false, issues: [] }, /no free issue marked for beginners/],
    ['GitHub is busy', () => ({ status: 429, body: { detail: 'Busy' } }), /GitHub isn’t sending its issues/],
  ])('offers safe files to start with when %s', async (_, reply, message) => {
    renderPage(reply)
    expect(await screen.findByText(message)).toBeInTheDocument()
    const starts = screen.getByRole('region', { name: 'Files that are safe to start with' })
    expect(within(starts).getByText('orders.py')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
