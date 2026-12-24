import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { REPO } from '../../test/fixtures'
import { mockApi } from '../../test/mockApi'
import { Notes } from './Notes'

const FILES = ['app/main.py', 'app/auth.py'].map((path) => ({
  path,
  language: 'python',
  line_count: 4,
  size_bytes: 120,
}))

function renderNotes(notes = '', save: { status?: number } = {}) {
  const calls = mockApi({
    'GET /api/repositories/1/files': FILES,
    'GET /api/repositories/1/graph': { commit_sha: null, files: [] },
    'GET /api/repositories/1/suggestions': ['How is this project organized?'],
    'PUT /api/repositories/1/notes': ({ body }) => ({
      status: save.status ?? 200,
      body: { ...REPO, ...(body as object) },
    }),
  })
  const router = createMemoryRouter(
    [
      {
        path: '/repos/:repoId',
        element: <Outlet context={{ ...REPO, notes }} />,
        children: [
          { path: 'notes', element: <Notes /> },
          { path: 'ask', element: <p>Ask page</p> },
        ],
      },
    ],
    { initialEntries: ['/repos/1/notes'] },
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  const saved = () => calls.filter((call) => call.method === 'PUT').map((call) => call.body)
  return { box: screen.getByLabelText<HTMLTextAreaElement>('Notes about shop'), router, saved }
}

afterEach(() => vi.unstubAllGlobals())

describe('Notes', () => {
  it('gathers files, questions and to-dos beside the page', async () => {
    renderNotes('See app/auth.py\nWhy two tokens?\n- [x] read it\n- [ ] run it')
    const index = within(screen.getByRole('complementary', { name: 'In these notes' }))

    expect(await index.findByRole('link', { name: 'app/auth.py' })).toHaveAttribute(
      'href',
      '/repos/1/files?path=app%2Fauth.py',
    )
    expect(index.getByRole('link', { name: 'Ask Gitlas' })).toHaveAttribute(
      'href',
      '/repos/1/ask?q=Why%20two%20tokens%3F',
    )
    expect(index.getByText('1 of 2 done')).toBeInTheDocument()
  })

  it('saves by itself once the typing stops', async () => {
    const { box, saved } = renderNotes()
    await userEvent.type(box, 'hello')
    expect(saved()).toEqual([])
    await waitFor(() => expect(saved()).toEqual([{ notes: 'hello' }]), { timeout: 2500 })
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })

  it('saves what is left when you go to another page', async () => {
    const { box, router, saved } = renderNotes()
    await userEvent.type(box, 'hi')
    await router.navigate('/repos/1/ask')
    await screen.findByText('Ask page')
    await waitFor(() => expect(saved()).toEqual([{ notes: 'hi' }]))
  })

  it('keeps the text and offers another try when saving fails', async () => {
    const { box, saved } = renderNotes('', { status: 500 })
    await userEvent.type(box, 'hi{Meta>}s{/Meta}')
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(box).toHaveValue('hi')
    expect(saved()).toHaveLength(2)
  })

  it('names a file with @ and the keyboard', async () => {
    const { box } = renderNotes()
    await waitFor(async () => {
      await userEvent.clear(box)
      await userEvent.type(box, 'See @au')
      expect(screen.getByRole('option', { name: 'app/auth.py' })).toBeInTheDocument()
    })
    await userEvent.type(box, '{Enter}first')
    expect(box).toHaveValue('See app/auth.py first')
  })

  it('continues a to-do list on Enter, and ends it on an empty one', async () => {
    const { box } = renderNotes()
    await userEvent.click(screen.getByRole('button', { name: 'To-do' }))
    await userEvent.type(box, 'one{Enter}two{Enter}{Enter}done')
    expect(box).toHaveValue('- [ ] one\n- [ ] two\ndone')
    await userEvent.click(screen.getByRole('checkbox', { name: 'two' }))
    expect(box).toHaveValue('- [ ] one\n- [x] two\ndone')
  })

  it('adds a file, a question and a to-do from the buttons beside the page', async () => {
    const { box } = renderNotes('Start here')
    await userEvent.click(screen.getByRole('button', { name: 'Add a file' }))
    await userEvent.click(await screen.findByRole('option', { name: 'app/main.py' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add a question' }))
    await userEvent.keyboard('Why two tokens{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Add a to-do' }))
    await userEvent.keyboard('run it')
    expect(box).toHaveValue('Start here\napp/main.py\nWhy two tokens?\n- [ ] run it')
    expect(screen.getByRole('link', { name: 'Ask Gitlas' })).toBeInTheDocument()
  })

  it('offers starting lines until you write your own', async () => {
    const { box } = renderNotes()
    await userEvent.click(await screen.findByRole('button', { name: 'How is this project organized?' }))
    expect(box).toHaveValue('How is this project organized?')
    expect(screen.queryByText('Or start with one of these:')).not.toBeInTheDocument()
  })
})
