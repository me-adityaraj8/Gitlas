import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import type { Timeline } from '../../lib/types'
import { REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { TimeTravel } from './TimeTravel'

const file = (path: string, imports: string[] = []) => ({ path, role: 'library', imports })
const TODAY = [file('app/main.py', ['app/db.py']), file('app/db.py'), file('app/mail.py')]
const moment = (id: number, label: string, status = 'ready') => ({ id, label, date: `202${id}-01-01T10:00:00Z`, status })
const EMPTY = { running: false, moments: [] }

function renderPage(timeline: object, extra: Parameters<typeof mockApi>[0] = {}, files: object[] = TODAY) {
  const calls = mockApi({
    'GET /api/repositories/1/graph': { commit_sha: REPO.commit_sha, files },
    'GET /api/repositories/1/timeline': timeline,
    'GET /api/repositories/1/timeline/1': [file('app/main.py')],
    'GET /api/repositories/1/timeline/2': [file('app/main.py', ['app/db.py']), file('app/db.py'), file('app/old.py')],
    ...extra,
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [{ path: '/repos/:repoId', element: <Outlet context={REPO} />, children: [{ path: 'time-travel', element: <TimeTravel /> }] }],
    { initialEntries: ['/repos/1/time-travel'] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return calls
}

describe('Time travel tab', () => {
  it('starts only when asked, then shows which versions are read', async () => {
    let timeline: object = EMPTY
    const running: Timeline = { running: true, moments: [moment(1, 'v1'), moment(2, 'v2', 'waiting')] as Timeline['moments'] }
    const calls = renderPage(() => ({ body: timeline }), {
      'POST /api/repositories/1/timeline': () => {
        timeline = running
        return { status: 202, body: running }
      },
    })
    const button = await screen.findByRole('button', { name: 'Read its past' })
    expect(calls.some((call) => call.method === 'POST')).toBe(false)

    await userEvent.click(button)
    expect(await screen.findByText(/Reading past versions from GitHub: 1 of 2/)).toBeInTheDocument()
  })

  it('opens on today and says what changed at the stop you drag to', async () => {
    renderPage({ running: false, moments: [moment(1, 'v1'), moment(2, 'v2')] })
    const slider = await screen.findByRole('slider', { name: 'Version' })
    expect(screen.getByRole('heading', { name: /^Today/ })).toBeInTheDocument()
    expect(screen.getByText(/Since v2: 1 new, 1 gone, 0 moved/)).toBeInTheDocument()

    fireEvent.change(slider, { target: { value: '1' } })
    expect(screen.getByRole('heading', { name: /^v2 1 Jan 2022/ })).toBeInTheDocument()
    expect(screen.getByText(/3 code files with 1 import between them/)).toBeInTheDocument()
    // A file that still exists opens on the map; one that is gone is only a name.
    expect(screen.getByRole('link', { name: 'app/db.py' })).toHaveAttribute('href', '/repos/1/map?path=app%2Fdb.py')
    expect(screen.queryByRole('link', { name: 'app/old.py' })).not.toBeInTheDocument()
  })

  it('leaves out versions that could not be read and offers to try again', async () => {
    renderPage({ running: false, moments: [moment(1, 'v1'), moment(3, 'v3', 'failed')] })
    expect(await screen.findByText(/1 version couldn't be read/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('slider')).toHaveAttribute('max', '1')
  })

  it('stays calm when GitHub is busy', async () => {
    renderPage(EMPTY, { 'POST /api/repositories/1/timeline': () => ({ status: 429, body: { detail: 'Busy' } }) })
    await userEvent.click(await screen.findByRole('button', { name: 'Read its past' }))
    expect(await screen.findByText(/GitHub is busy right now/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says so when there is no code it can follow', async () => {
    renderPage(EMPTY, {}, [])
    expect(await screen.findByText('Nothing to chart')).toBeInTheDocument()
  })
})
