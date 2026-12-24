import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../components/AuthProvider'
import { PlanMeter } from '../components/PlanMeter'
import { setToken } from '../lib/api'
import { FREE_USAGE } from '../test/fixtures'
import { mockApi } from '../test/mockApi'
import { Pricing } from './Pricing'

function renderPage(element = <Pricing />) {
  const router = createMemoryRouter([
    { path: '/', element },
    { path: '/sign-up', element: <p>Sign up page</p> },
  ])
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return router
}

afterEach(() => {
  setToken(null)
  vi.unstubAllGlobals()
})

describe('Pricing', () => {
  it('says that Pro isn’t on sale, and what isn’t built yet', () => {
    mockApi({})
    renderPage()

    const table = screen.getByRole('table', { name: 'What Free and Pro include' })
    expect(within(table).getByText('Not on sale yet')).toBeVisible()
    expect(within(table).getByRole('row', { name: 'How many you can add 5 25' })).toBeVisible()
    expect(
      within(table).getByRole('row', { name: 'Search by meaning Not included Planned' }),
    ).toBeVisible()
  })

  it('sends a visitor to sign up, and back here afterwards', async () => {
    mockApi({})
    const router = renderPage()

    await userEvent.click(screen.getByRole('link', { name: 'Get early access' }))

    expect(router.state.location.pathname).toBe('/sign-up')
    expect(router.state.location.search).toBe('?next=/pricing')
  })

  it('puts a signed-in user on the early-access list, and takes them off again', async () => {
    setToken('token')
    const calls = mockApi({
      'GET /api/auth/me': { id: 1, email: 'ada@example.com', created_at: '2026-12-19T10:00:00Z' },
      'GET /api/usage': FREE_USAGE,
      'PUT /api/early-access': ({ body }: { body: unknown }) => ({
        body: { ...FREE_USAGE, early_access: (body as { wanted: boolean }).wanted },
      }),
    })
    renderPage()

    const button = await screen.findByRole('button', { name: 'Get early access' })
    await vi.waitFor(() => expect(button).toBeEnabled())
    await userEvent.click(button)
    expect(await screen.findByText(/You’re on the early-access list/)).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: 'Leave the list' }))
    expect(await screen.findByRole('button', { name: 'Get early access' })).toBeVisible()
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      { wanted: true },
      { wanted: false },
    ])
  })

  it('adds up what a month of credits covers', () => {
    mockApi({})
    renderPage()
    expect(screen.getByText('800 credits.')).toBeVisible()

    fireEvent.change(screen.getByRole('slider', { name: 'Questions to a strong model' }), {
      target: { value: '80' },
    })

    expect(screen.getByText('1,200 credits.')).toBeVisible()
    expect(screen.getByText('200 more than a month holds.')).toBeVisible()
  })
})

describe('PlanMeter', () => {
  it('shows what is used, and that nobody loses a repository', () => {
    mockApi({})
    renderPage(<PlanMeter usage={FREE_USAGE} />)

    expect(screen.getByRole('heading', { name: 'Free plan' })).toBeVisible()
    expect(screen.getByRole('meter', { name: 'Questions today' })).toHaveAttribute('aria-valuenow', '2')
    expect(screen.getByText('You keep all of them')).toBeVisible()
    expect(screen.getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing')
  })

  it('shows credits on Pro', () => {
    mockApi({})
    renderPage(
      <PlanMeter
        usage={{
          ...FREE_USAGE,
          plan: 'pro',
          questions_per_day: null,
          wikis_per_month: null,
          credits_per_month: 1000,
          repositories_max: 25,
        }}
      />,
    )

    expect(screen.getByRole('meter', { name: 'Credits this month' })).toBeVisible()
    expect(screen.queryByRole('meter', { name: 'Questions today' })).toBeNull()
  })
})
