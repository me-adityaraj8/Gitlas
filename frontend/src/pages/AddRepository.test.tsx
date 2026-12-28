import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { mockApi } from '../test/mockApi'
import { AddRepository } from './AddRepository'

afterEach(() => vi.unstubAllGlobals())

describe('AddRepository', () => {
  it('fills in the link it was opened with, and tells the server’s size limits', async () => {
    mockApi({ 'GET /api/usage': { max_repo_files: 4000, max_repo_bytes: 20_000_000 } })
    const router = createMemoryRouter([{ path: '/repos/new', element: <AddRepository /> }], {
      initialEntries: ['/repos/new?url=https%3A%2F%2Fgithub.com%2Focto%2Fempty'],
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    expect(screen.getByLabelText('GitHub repository')).toHaveValue('https://github.com/octo/empty')
    expect(await screen.findByText(/over 4,000 files or 20 MB of code/)).toBeInTheDocument()
  })

  it('leads to the repositories when the account is full', async () => {
    mockApi({
      'GET /api/usage': { max_repo_files: 4000, max_repo_bytes: 20_000_000 },
      'POST /api/repositories': () => ({
        status: 409,
        body: { detail: 'You can add up to 10 repositories. Delete one first.' },
      }),
    })
    const router = createMemoryRouter(
      [
        { path: '/repos/new', element: <AddRepository /> },
        { path: '/repos', element: <p>All sheets</p> },
      ],
      { initialEntries: ['/repos/new?url=octo%2Fshop'] },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Add and index' }))
    expect(await screen.findByText(/Delete one first/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Your repositories' }))
    expect(screen.getByText('All sheets')).toBeInTheDocument()
  })
})
