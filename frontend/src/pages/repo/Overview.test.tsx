import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO } from '../../test/fixtures'
import { Overview } from './Overview'

describe('Overview', () => {
  it('says while indexing that a very large repository is indexed in part', () => {
    const warning = 'This is a very large repository, so Gitlas is indexing its 5,000 most important files.'
    const repo = { ...REPO, status: 'indexing', stage: 'processing', warning }
    const router = createMemoryRouter([
      { element: <Outlet context={repo} />, children: [{ path: '/', element: <Overview /> }] },
    ])
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    expect(screen.getByText(warning)).toBeInTheDocument()
  })
})
