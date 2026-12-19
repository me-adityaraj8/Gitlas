import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { REPO } from '../test/fixtures'
import { mockApi } from '../test/mockApi'
import { CommandPalette } from './CommandPalette'

afterEach(() => vi.unstubAllGlobals())

describe('CommandPalette', () => {
  it('jumps to a file with the keyboard', async () => {
    mockApi({
      'GET /api/repositories': [REPO],
      'GET /api/repositories/1/files': [
        { path: 'app/auth.py', language: 'python', line_count: 4, size_bytes: 100 },
        { path: 'README.md', language: 'markdown', line_count: 9, size_bytes: 300 },
      ],
    })
    const onClose = vi.fn()
    const router = createMemoryRouter(
      [{ path: '/repos/:repoId/*', element: <CommandPalette onClose={onClose} /> }],
      { initialEntries: ['/repos/1'] },
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    await userEvent.type(screen.getByRole('combobox'), 'auth')
    // Two actions come first (search, ask), then the matching file.
    expect(await screen.findByRole('option', { name: 'app/auth.py' })).toBeInTheDocument()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    expect(onClose).toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/repos/1/files')
    expect(router.state.location.search).toBe('?path=app%2Fauth.py')
  })
})
