import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  renderDashboard()
}

function renderDashboard() {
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

it('deletes a repository from its sheet, but only after asking', async () => {
  let repos = [repo(1), repo(2)]
  const calls = mockApi({
    'GET /api/repositories': () => ({ body: repos }),
    'GET /api/usage': () => ({ body: { ...LIMITS, repositories: repos.length } }),
    'DELETE /api/repositories/1': () => {
      repos = [repo(2)]
      return { status: 204 }
    },
  })
  renderDashboard()
  const deletions = () => calls.filter((call) => call.method === 'DELETE').map((call) => call.path)

  const trash = await screen.findByRole('button', { name: 'Delete octo/shop1' })
  await userEvent.click(trash)
  expect(screen.getByText(/conversations, notes and wiki/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(trash).toHaveFocus()
  expect(deletions()).toEqual([])

  await userEvent.click(trash)
  await userEvent.click(screen.getByRole('button', { name: 'Delete repository' }))
  await waitFor(() => expect(screen.queryByRole('link', { name: 'octo/shop1' })).not.toBeInTheDocument())
  expect(deletions()).toEqual(['/api/repositories/1'])
  expect(screen.getByRole('link', { name: 'octo/shop2' })).toBeInTheDocument()
  expect(await screen.findByText('1 of 3 repositories')).toBeInTheDocument()
})

it('does not delete a repository that is being indexed', async () => {
  show([repo(1, { status: 'indexing', stage: 'downloading', folders: [], indexed_at: null }), repo(2)])
  expect(await screen.findByRole('button', { name: 'Delete octo/shop1' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Delete octo/shop2' })).toBeEnabled()
})
