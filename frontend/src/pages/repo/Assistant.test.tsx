import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AUTH_FILE, REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { Assistant } from './Assistant'

const CITATION = { id: 'S1', path: 'app/auth.py', start_line: 3, end_line: 4, symbol: 'verify_token' }

const ANSWER = {
  id: 12,
  role: 'assistant',
  content: 'Tokens are checked by `verify_token` [S1].',
  citations: [CITATION],
  evidence: 'sufficient',
  retrieval: { mode: 'hybrid', notice: null, retrieval_ms: 8, sources: [{ ...CITATION, score: 1 }] },
  model: 'claude-opus-5-5',
  input_tokens: 1200,
  output_tokens: 80,
  latency_ms: 5400,
  created_at: '2026-12-19T10:05:00Z',
}

const QUESTION = {
  ...ANSWER,
  id: 11,
  role: 'user',
  content: 'How are tokens verified?',
  citations: [],
  evidence: null,
  retrieval: null,
  model: null,
  input_tokens: null,
  output_tokens: null,
  latency_ms: null,
}

const CONVERSATION = {
  id: 7,
  repository_id: 1,
  title: 'How are tokens verified?',
  created_at: '2026-12-19T10:05:00Z',
  updated_at: '2026-12-19T10:05:00Z',
}

function apiRoutes(assistant = true) {
  return {
    'GET /api/health': { status: 'ok', database: 'up', semantic_search: true, assistant },
    'GET /api/usage': {
      questions_today: 0,
      questions_per_day: 50,
      questions_left: 50,
      credits_per_month: null,
      repositories: 1,
      repositories_max: 10,
    },
    'GET /api/repositories/1/suggestions': ['How are tokens verified?'],
    'POST /api/conversations': { conversation: CONVERSATION, question: QUESTION, answer: ANSWER },
    'GET /api/conversations/7': { ...CONVERSATION, messages: [QUESTION, ANSWER] },
    'GET /api/repositories/1/files/content': AUTH_FILE,
  }
}

function renderAssistant() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={REPO} />,
        children: [{ path: 'ask', element: <Assistant /> }],
      },
    ],
    { initialEntries: ['/repos/1/ask'] },
  )
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router, ...view }
}

afterEach(() => vi.unstubAllGlobals())

describe('Assistant', () => {
  it('answers a starter question and opens the cited lines', async () => {
    const calls = mockApi(apiRoutes())
    const { router, container } = renderAssistant()

    await userEvent.click(await screen.findByRole('button', { name: 'How are tokens verified?' }))

    expect(await screen.findByText(/Tokens are checked by/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Source 1: app/auth.py L3–4' })).toBeInTheDocument()
    expect(screen.getByText('Supported by the code')).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      repository_id: 1,
      question: 'How are tokens verified?',
    })
    // The new conversation's id goes into the URL, so a reload keeps it.
    await waitFor(() => expect(router.state.location.search).toBe('?c=7'))
    // The first reference opens beside the answer with its lines highlighted.
    await waitFor(() =>
      expect(container.querySelector('aside [data-line="3"]')).toHaveClass('line-highlight'),
    )
    expect(container.querySelector('aside [data-line="1"]')).not.toHaveClass('line-highlight')
  })

  it('explains when the assistant is turned off', async () => {
    mockApi(apiRoutes(false))
    renderAssistant()

    expect(await screen.findByText(/no AI model key/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled()
  })
})
