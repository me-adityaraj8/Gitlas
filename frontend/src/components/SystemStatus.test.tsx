import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SystemStatus } from './SystemStatus'

function renderWithClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SystemStatus />
    </QueryClientProvider>,
  )
}

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })))
}

async function expectStatus(text: string) {
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text))
}

afterEach(() => vi.unstubAllGlobals())

describe('SystemStatus', () => {
  it('starts in a checking state', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    renderWithClient()
    expect(screen.getByRole('status')).toHaveTextContent('API checking')
  })

  it('shows API and database online', async () => {
    mockFetch(200, { status: 'ok', database: 'up', semantic_search: false, assistant: false })
    renderWithClient()
    await expectStatus('API online')
    await expectStatus('Database online')
  })

  it('shows the database offline when the API reports 503', async () => {
    mockFetch(503, { status: 'degraded', database: 'down', semantic_search: false, assistant: false })
    renderWithClient()
    await expectStatus('API online')
    await expectStatus('Database offline')
  })

  it('shows both offline when the API cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    renderWithClient()
    await expectStatus('API offline')
    await expectStatus('Database offline')
  })
})
