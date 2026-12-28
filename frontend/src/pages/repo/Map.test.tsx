import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO } from '../../test/fixtures'
import type { Insights } from '../../lib/types'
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

function renderMap(path: string, repo = REPO) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={repo} />,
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
  it('groups files by folder and starts with the most depended-on ones', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map')

    expect(await screen.findByText('Pick a file to map')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /tests\s*1/ })).toBeInTheDocument()
    expect(screen.getByText('imported by 2')).toBeInTheDocument()
  })

  it('says how many files are not on the map, and why', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    const languages = [
      { language: 'python', files: 4, lines: 90 },
      { language: 'markdown', files: 2, lines: 900 },
      { language: 'shell', files: 6, lines: 60 },
    ]
    renderMap('/repos/1/map', { ...REPO, files_indexed: 12, insights: { languages } as Insights })

    expect(
      await screen.findByText(/^8 other indexed files are not on the map, mostly Shell and Markdown\./),
    ).toBeInTheDocument()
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

  it('filters the list and the drawing by category', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map?path=app%2Forders.py')

    await userEvent.click(await screen.findByRole('button', { name: /^Tests/ }))

    expect(screen.getByRole('button', { name: 'Map tests/test_orders.py' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Map app/main.py' })).not.toBeInTheDocument()
  })

  it('fills the screen with the map, and Escape brings the page back', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map')

    await userEvent.click(await screen.findByRole('button', { name: 'Full screen' }))
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument()

    // Choosing a file and going back to the whole repository both stay in full screen.
    await userEvent.click(screen.getByRole('button', { name: 'Map app/db.py' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Whole repo' }))
    expect(screen.getByRole('button', { name: 'Map app/db.py' })).not.toHaveAttribute('aria-current')

    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument()
  })

  it('collapses a folder, and resets the layout', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map?path=app%2Fdb.py')

    const [folder] = await screen.findAllByRole('button', { name: 'Folder app' })
    await userEvent.click(folder)
    expect(screen.queryByRole('button', { name: 'Map app/orders.py' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Reset the layout' }))
    expect(screen.getByRole('button', { name: 'Map app/orders.py' })).toBeInTheDocument()
  })

  it('moves a folder card with the arrow keys', async () => {
    mockApi({ 'GET /api/repositories/1/graph': GRAPH })
    renderMap('/repos/1/map?path=app%2Fdb.py')

    const [folder] = await screen.findAllByRole('button', { name: 'Folder app' })
    const reset = screen.getByRole('button', { name: 'Reset the layout' })
    expect(reset).toBeDisabled()
    folder.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(reset).toBeEnabled()
  })
})
