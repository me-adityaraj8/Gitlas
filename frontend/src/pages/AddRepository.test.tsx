import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { AddRepository } from './AddRepository'

describe('AddRepository', () => {
  it('fills in the repository from the link it was opened with', () => {
    const router = createMemoryRouter([{ path: '/repos/new', element: <AddRepository /> }], {
      initialEntries: ['/repos/new?url=https%3A%2F%2Fgithub.com%2Focto%2Fempty'],
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    expect(screen.getByLabelText('GitHub repository')).toHaveValue('https://github.com/octo/empty')
  })
})
