import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { REPO } from '../../test/fixtures'
import { Overview } from './Overview'

describe('Overview', () => {
  it.each([
    ['indexing', 'This is a very large repository, so Gitlas is indexing its 5,000 most important files.'],
    ['ready', 'This repository is very large: its 5,000 main files were indexed, 900 others were left out.'],
  ])('says that a very large repository is indexed in part (%s)', (status, warning) => {
    const repo = { ...REPO, status, stage: 'processing', warning }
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
