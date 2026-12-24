import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../components/AuthProvider'
import examples from '../data/flaskExamples.json'
import { mockApi } from '../test/mockApi'
import { Landing } from './Landing'
import { FLASK, PLACES } from './landing/flask'

const scrollIntoView = vi.fn()

function renderLanding() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/', element: <Landing /> },
    { path: '/sign-up', element: <p>Sign up page</p> },
  ])
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return router
}

const section = (id: string) => within(document.getElementById(id)!)
const chosenFile = () => within(screen.getByRole('complementary', { name: 'Chosen file' }))

beforeEach(() => {
  mockApi({
    'GET /api/health': { status: 'ok', database: 'up', semantic_search: false, assistant: false },
    'GET /api/wikis': [],
  })
  // jsdom has none of these.
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView = scrollIntoView
})

afterEach(() => {
  vi.unstubAllGlobals()
  scrollIntoView.mockClear()
})

describe('Landing', () => {
  it('ends with an invitation that takes a repository too, and says who made Gitlas', async () => {
    const router = renderLanding()
    const heading = screen.getByRole('heading', { name: /^Map any repository/ })
    expect(heading).toBeVisible() // plain text where the browser can't draw the chart

    await userEvent.click(screen.getByRole('button', { name: 'chalk/chalk' }))
    expect(screen.getByLabelText(/^Map any repository/)).toHaveValue('chalk/chalk')
    expect(screen.getByRole('link', { name: 'Aditya' })).toHaveAttribute(
      'href',
      'https://me-adityaraj8.vercel.app',
    )
    expect(screen.getByRole('link', { name: 'github.com/me-adityaraj8' })).toHaveAttribute(
      'href',
      'https://github.com/me-adityaraj8',
    )

    await userEvent.type(screen.getByLabelText(/^Map any repository/), '{Enter}')
    expect(await screen.findByText('Sign up page')).toBeInTheDocument()
    const next = new URLSearchParams(router.state.location.search).get('next')
    expect(next).toBe(`/repos/new?url=${encodeURIComponent('chalk/chalk')}`)
  })

  it('hands the example notes over to the visitor', async () => {
    renderLanding()
    const notes = section('notes')
    const box = notes.getByLabelText<HTMLTextAreaElement>('Notes about Flask')

    await userEvent.click(box) // the page is still being written: a click finishes it
    expect(notes.getByRole('link', { name: 'src/flask/ctx.py' })).toHaveAttribute(
      'href',
      expect.stringContaining('github.com/pallets/flask/blob/'),
    )
    expect(notes.getByRole('link', { name: 'Ask Gitlas' })).toHaveAttribute('href', '#answers')

    await userEvent.type(box, '{Enter}See src/flask/blueprints.py')
    expect(notes.getByRole('link', { name: 'src/flask/blueprints.py' })).toBeInTheDocument()
  })

  it('takes a pasted link through sign-up', async () => {
    const router = renderLanding()
    await userEvent.type(screen.getByLabelText('GitHub repository to map'), 'github.com/octo/shop')
    await userEvent.click(screen.getAllByRole('button', { name: 'Map it' })[0])

    expect(await screen.findByText('Sign up page')).toBeInTheDocument()
    const next = new URLSearchParams(router.state.location.search).get('next')
    expect(next).toBe(`/repos/new?url=${encodeURIComponent('github.com/octo/shop')}`)
  })

  it('reads any file of the example, on the map and in the diagram', async () => {
    renderLanding()
    expect(chosenFile().getByRole('heading', { name: 'src/flask/app.py' })).toBeInTheDocument()

    await userEvent.click(section('map').getByRole('button', { name: 'Map src/flask/helpers.py' }))
    expect(chosenFile().getByRole('heading', { name: 'src/flask/helpers.py' })).toBeInTheDocument()
    expect(chosenFile().getByRole('link', { name: 'Read it on GitHub' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/github\.com\/pallets\/flask\/blob\/49943b5\w+\/src\/flask\/helpers\.py$/),
    )

    await userEvent.click(section('map').getByRole('radio', { name: 'Architecture' }))
    expect(screen.getByRole('region', { name: 'Architecture diagram' })).toBeInTheDocument()
    await userEvent.click(section('map').getByRole('button', { name: /^scaffold\.py/ }))
    expect(chosenFile().getByRole('heading', { name: 'src/flask/sansio/scaffold.py' })).toBeInTheDocument()
  })

  it('counts what an edit reaches and opens that list on the map', async () => {
    renderLanding()
    expect(section('impact').getByText(/74 could notice a change here: 17 import it directly, 57 more/)).toBeInTheDocument()

    await userEvent.click(section('impact').getByRole('radio', { name: /^db\.py/ }))
    expect(section('impact').getByText(/8 could notice a change here: 7 import it directly, 1 more/)).toBeInTheDocument()

    await userEvent.click(section('impact').getByRole('button', { name: 'Read the whole list on the map' }))
    expect(chosenFile().getByText('What if I change db.py?')).toBeInTheDocument()
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' })
  })

  it('shows the lines behind the answer that is open', async () => {
    renderLanding()
    const answers = section('answers')
    expect(answers.getByText('L284–385')).toBeInTheDocument()

    await userEvent.click(answers.getByRole('button', { name: 'What happens between wsgi_app and finalize_request?' }))
    expect(answers.getByText('L1056–1090')).toBeInTheDocument()

    await userEvent.click(answers.getAllByRole('button', { name: /^Source 2:/ })[0])
    expect(answers.getByText('L1627–1677')).toBeInTheDocument()
  })
})

describe('the Flask example', () => {
  it('has a place on the map for every file and import', () => {
    expect(PLACES).toHaveLength(80)
    for (const file of PLACES) for (const path of file.imports) expect(FLASK.files.has(path)).toBe(true)
  })

  it('cites only sources that came with the answer, and shows their lines', () => {
    for (const { text, sources } of [...examples.answers, examples.explain]) {
      const cited = new Set([...text.matchAll(/\[(S\d+)\]/g)].map((match) => match[1]))
      expect([...cited].sort()).toEqual(sources.map((source) => source.id))
    }
    for (const source of examples.answers.flatMap((answer) => answer.sources)) {
      const last = source.first_line + source.code.split('\n').length - 1
      expect(source.first_line).toBeLessThanOrEqual(source.start_line)
      expect(source.show).toBeLessThanOrEqual(last)
    }
  })
})
