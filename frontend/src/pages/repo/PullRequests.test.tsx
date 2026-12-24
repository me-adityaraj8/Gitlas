import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { PullRequests } from './PullRequests'

const GRAPH = {
  commit_sha: REPO.commit_sha,
  files: [
    { path: 'app/main.py', role: 'library', imports: ['app/orders.py'] },
    { path: 'app/orders.py', role: 'library', imports: [] },
    { path: 'tests/test_orders.py', role: 'tests', imports: ['app/orders.py'] },
  ],
}
const SUMMARY = {
  number: 7,
  title: 'Sort orders by date',
  author: 'ada',
  draft: false,
  created_at: '2026-12-20T10:00:00Z',
}
const PULL = {
  ...SUMMARY,
  state: 'open',
  html_url: 'https://github.com/octo/shop/pull/7',
  changed_files: 2,
  additions: 5,
  deletions: 1,
  files: [
    { path: 'app/orders.py', previous_path: null, status: 'modified', additions: 4, deletions: 1 },
    { path: 'README.md', previous_path: null, status: 'modified', additions: 1, deletions: 0 },
  ],
}

function renderPage(path = '/repos/1/pulls') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={REPO} />,
        children: [{ path: 'pulls', element: <PullRequests /> }],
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

describe('Pull requests tab', () => {
  it('checks a pull request picked from the open ones', async () => {
    mockApi({
      'GET /api/repositories/1/graph': GRAPH,
      'GET /api/repositories/1/pulls': [SUMMARY],
      'GET /api/repositories/1/pulls/7': PULL,
    })
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: /Sort orders by date/ }))

    expect(await screen.findByText(/^It changes/)).toHaveTextContent('It changes 2 files and could reach 2 more.')
    const tests = screen.getByRole('region', { name: 'Tests to rerun' })
    expect(within(tests).getByText('test_orders.py')).toBeInTheDocument()
    expect(screen.getByText('not on the map')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Map app/orders.py' })).toBeInTheDocument()
  })

  it('explains a wrong link without asking the server', async () => {
    const calls = mockApi({ 'GET /api/repositories/1/graph': GRAPH, 'GET /api/repositories/1/pulls': [] })
    renderPage()

    await userEvent.type(await screen.findByLabelText('Pull request link or number'), 'github.com/ada/blog/pull/3')
    await userEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('alert')).toHaveTextContent('That pull request belongs to ada/blog.')
    expect(calls.some((call) => call.path.endsWith('/pulls/3'))).toBe(false)
  })

  it('still works by link when GitHub cannot list the open ones', async () => {
    mockApi({
      'GET /api/repositories/1/graph': GRAPH,
      'GET /api/repositories/1/pulls': () => ({ status: 429, body: { detail: 'Busy' } }),
    })
    renderPage()

    expect(await screen.findByRole('link', { name: /Find one on GitHub/ })).toBeInTheDocument()
    expect(screen.queryByText('Busy')).not.toBeInTheDocument()
  })
})
