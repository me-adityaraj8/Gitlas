import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { DependencyMap } from './Map'

const GRAPH = {
  commit_sha: REPO.commit_sha,
  files: [
    { path: 'app/main.py', role: 'library', imports: ['app/orders.py'] },
    { path: 'app/orders.py', role: 'library', imports: ['app/db.py'] },
    { path: 'app/db.py', role: 'config', imports: [] },
    { path: 'tests/test_orders.py', role: 'tests', imports: ['app/orders.py'] },
  ],
}

function renderMap(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={REPO} />,
        children: [{ path: 'map', element: <DependencyMap /> }],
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

describe('Map tab', () => {
  it('groups files and starts with the most depended-on ones', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map')

    expect(await screen.findByText('Pick a file to map')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Tests\s*1/ })).toBeInTheDocument()
    expect(screen.getByText('imported by 2')).toBeInTheDocument()
  })

  it('reads a file both ways and switches to its impact', async () => {
    const calls = mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map?path=app%2Fdb.py')

    const importers = await screen.findByRole('region', { name: 'Imported by' })
    expect(within(importers).getByText('orders.py')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: 'Impact' }))

    expect(screen.getByText('What if I change db.py?')).toBeInTheDocument()
    expect(screen.getByText(/1 direct, 2 indirect, including 1 test to rerun/)).toBeInTheDocument()
    expect(screen.getAllByText(/2 steps via/).length).toBe(2)
    expect(calls.filter((call) => call.path.includes('/graph'))).toHaveLength(1)
  })

  it('moves to a file clicked on the drawing', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map')

    await userEvent.click(await screen.findByRole('button', { name: 'Map app/db.py' }))

    const importers = screen.getByRole('region', { name: 'Imported by' })
    expect(within(importers).getByText('orders.py')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Map app/db.py' })).toHaveAttribute('aria-current', 'true')
  })
})
