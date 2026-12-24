import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { Search } from './Search'

const NOTICE = 'Semantic search is off on this server, so these are keyword results.'

function renderAt(path: string) {
  mockApi({
    'GET /api/repositories/1/search': {
      query: 'token',
      mode: 'keyword',
      notice: NOTICE,
      took_ms: 3,
      results: [],
      files: [],
    },
  })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={{ ...REPO, chunks_embedded: 0 }} />,
        children: [{ path: 'search', element: <Search /> }],
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('Search in a repository without embeddings', () => {
  it('says up front that results will be by keyword', async () => {
    renderAt('/repos/1/search')
    expect(await screen.findByText(/isn't ready for this repository yet/)).toBeInTheDocument()
  })

  it('says it only once when there are results', async () => {
    renderAt('/repos/1/search?q=token')
    expect(await screen.findByText(NOTICE)).toBeInTheDocument()
    expect(screen.getAllByText(/these are keyword results/)).toHaveLength(1)
  })
})
