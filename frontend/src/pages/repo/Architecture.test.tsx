import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { Architecture } from './Architecture'

const FACTS = { folders: [], most_imported: [], folder_links: [], packages: [{ name: 'fastapi', files: 2 }], edges: 3 }
const GRAPH = {
  commit_sha: REPO.commit_sha,
  files: [
    { path: 'app/main.py', role: 'library', imports: ['app/orders.py'] },
    { path: 'app/orders.py', role: 'library', imports: ['db/session.py'] },
    { path: 'db/session.py', role: 'library', imports: [] },
    { path: 'tests/test_orders.py', role: 'tests', imports: ['app/orders.py'] },
  ],
}

function renderPage(facts: object) {
  mockApi({
    'GET /api/repositories/1/architecture': facts,
    'GET /api/repositories/1/graph': GRAPH,
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [{ path: '/repos/:repoId', element: <Outlet context={REPO} />, children: [
          { path: 'architecture', element: <Architecture /> },
          { path: 'map', element: <p>The map</p> },
        ] }],
    { initialEntries: ['/repos/1/architecture'] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

describe('Architecture tab', () => {
  it('draws the code, explains a picked block, and adds tests when asked', async () => {
    renderPage(FACTS)

    await userEvent.click(await screen.findByRole('button', { name: /^orders\.py/ }))
    expect(screen.getByText('app/orders.py imports')).toBeInTheDocument()

    expect(screen.queryByRole('button', { name: /^test_orders\.py/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Show tests and examples (1)' }))
    expect(screen.getByRole('button', { name: /^test_orders\.py/ })).toBeInTheDocument()
  })

  it('opens a file on the map', async () => {
    const router = renderPage(FACTS)

    await userEvent.click(await screen.findByRole('button', { name: /^orders\.py/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Open orders.py on the map' }))

    expect(screen.getByText('The map')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?path=app%2Forders.py')
  })

  it('says so when there are no imports to draw', async () => {
    renderPage({ ...FACTS, edges: 0 })
    expect(await screen.findByText(/there is nothing to draw/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Architecture diagram' })).not.toBeInTheDocument()
  })
})
