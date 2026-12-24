import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { AUTH_FILE, REPO } from '../test/fixtures'
import { mockApi } from '../test/mockApi'
import { ExplainPanel } from './ExplainPanel'

const CITATION = { id: 'S1', path: 'app/auth.py', start_line: 3, end_line: 4, symbol: 'verify_token' }
const BASE = {
  citations: [],
  evidence: null,
  retrieval: null,
  model: null,
  input_tokens: null,
  output_tokens: null,
  latency_ms: null,
  created_at: '2026-12-22T10:05:00Z',
}

function renderPanel(assistant = true) {
  const calls = mockApi({
    'GET /api/health': { status: 'ok', database: 'up', semantic_search: true, assistant },
    'GET /api/usage': {
      questions_today: 0,
      questions_per_day: 50,
      questions_left: 50,
      credits_per_month: null,
      repositories: 1,
      repositories_max: 10,
    },
    'GET /api/repositories/1/files/content': AUTH_FILE,
    'POST /api/conversations': {
      conversation: { id: 7, repository_id: 1, title: 'Tokens', created_at: '', updated_at: '' },
      question: { ...BASE, id: 11, role: 'user', content: 'In app/auth.py: why?' },
      answer: {
        ...BASE,
        id: 12,
        role: 'assistant',
        content: 'It checks tokens [S1].',
        citations: [CITATION],
        evidence: 'sufficient',
      },
    },
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ExplainPanel repo={REPO} path="app/auth.py" />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return calls
}

describe('ExplainPanel', () => {
  it('asks about the chosen file, and opens a reference beside the map', async () => {
    const calls = renderPanel()
    expect(calls.some((call) => call.method === 'POST')).toBe(false)

    await userEvent.type(screen.getByLabelText('Ask about auth.py'), 'why?{Enter}')

    expect(await screen.findByText(/It checks tokens/)).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      repository_id: 1,
      question: 'In app/auth.py: why?',
    })

    await userEvent.click(screen.getByRole('button', { name: /Source 1/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Back to the answer' }))
    expect(screen.getByText(/It checks tokens/)).toBeInTheDocument()
  })

  it('says so when the assistant is off', async () => {
    renderPanel(false)
    expect(await screen.findByText(/assistant is off/)).toBeInTheDocument()
  })
})
