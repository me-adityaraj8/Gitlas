import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { Repository } from '../lib/types'
import { REPO } from '../test/fixtures'
import { mockApi } from '../test/mockApi'
import { Dashboard } from './Dashboard'

// jsdom can't draw, and says so in the log every time it is asked to.
beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const LIMITS = {
  repositories_max: 3,
  questions_left: 50,
  questions_per_day: 50,
  max_repo_files: 5000,
  max_repo_bytes: 30_000_000,
}

function show(repos: Repository[]) {
  mockApi({
    'GET /api/repositories': repos,
    'GET /api/usage': { ...LIMITS, repositories: repos.length },
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const repo = (id: number, changes: Partial<Repository> = {}): Repository => ({
  ...REPO,
  id,
  name: `shop${id}`,
  full_name: `octo/shop${id}`,
  ...changes,
})

it('starts a new account with the form', async () => {
  show([])
  expect(await screen.findByText('Add your first repository')).toBeInTheDocument()
  expect(screen.getByLabelText('GitHub repository')).toBeInTheDocument()
})

it('shows an only repository with links to its pages, and the form below it', async () => {
  show([repo(1)])
  expect(await screen.findByRole('link', { name: 'octo/shop1' })).toHaveAttribute('href', '/repos/1')
  expect(screen.getByRole('link', { name: /^Ask/ })).toHaveAttribute('href', '/repos/1/ask')
  expect(screen.getByText('Chart another repository')).toBeInTheDocument()
  expect(screen.getByLabelText('GitHub repository')).toBeInTheDocument()
})

it('offers no empty sheet once the limit is reached', async () => {
  show([repo(1), repo(2), repo(3)])
  expect(await screen.findByText('3 of 3 repositories')).toBeInTheDocument()
  expect(screen.queryByText('Chart another repository')).not.toBeInTheDocument()
})

it('shows progress instead of links while a repository is being indexed', async () => {
  show([repo(1, { status: 'indexing', stage: 'downloading', folders: [], indexed_at: null }), repo(2)])
  expect(await screen.findByRole('progressbar', { name: 'Indexing octo/shop1' })).toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Pages of octo/shop1' })).not.toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Pages of octo/shop2' })).toBeInTheDocument()
})
