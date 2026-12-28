import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { mockApi } from '../test/mockApi'
import { ConnectMcp } from './ConnectMcp'

const NOW = new Date().toISOString()

/** A server that remembers whether there is a key. */
function mockKey(start: { created_at: string | null; used_at: string | null }) {
  let status = start
  return mockApi({
    'GET /api/mcp-key': () => ({ body: status }),
    'POST /api/mcp-key': () => {
      status = { created_at: NOW, used_at: null }
      return { status: 201, body: { key: 'gitlas_new' } }
    },
    'DELETE /api/mcp-key': () => {
      status = { created_at: null, used_at: null }
      return { status: 204 }
    },
  })
}

async function openPanel() {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ConnectMcp />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await user.click(screen.getByRole('button', { name: 'Connect MCP' }))
  return user
}

describe('ConnectMcp', () => {
  it('makes a key and puts it into the command to copy', async () => {
    mockKey({ created_at: null, used_at: null })
    const user = await openPanel()

    expect(await screen.findByText('Not connected yet')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Bearer YOUR_KEY')
    await user.click(screen.getByRole('button', { name: 'Create a key' }))

    expect(await screen.findByText('Waiting for your app to call')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'claude mcp add --transport http --scope user gitlas http://localhost:3000/api/mcp --header "Authorization: Bearer gitlas_new"',
    )
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await navigator.clipboard.readText()).toContain('Bearer gitlas_new')
  })

  it('has settings for each app, chosen with the mouse or the arrow keys', async () => {
    mockKey({ created_at: null, used_at: null })
    const user = await openPanel()

    await user.click(await screen.findByRole('tab', { name: 'Cursor' }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('~/.cursor/mcp.json')
    await user.keyboard('{ArrowRight}')

    expect(screen.getByRole('tab', { name: 'VS Code' })).toHaveFocus()
    expect(screen.getByRole('tabpanel')).toHaveTextContent('~/.copilot/mcp-config.json')
  })

  it('shows that an app has connected, and asks before replacing its key', async () => {
    const calls = mockKey({ created_at: NOW, used_at: NOW })
    const user = await openPanel()

    expect(await screen.findByText(/^Connected, used/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Replace key' }))
    expect(screen.getByText(/will stop working/)).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Replace the key' }))
    await waitFor(() => expect(screen.getByRole('tabpanel')).toHaveTextContent('gitlas_new'))
  })

  it('removes the key', async () => {
    mockKey({ created_at: NOW, used_at: NOW })
    const user = await openPanel()

    await user.click(await screen.findByRole('button', { name: 'Remove key' }))
    await user.click(screen.getByRole('button', { name: 'Remove the key' }))

    expect(await screen.findByText('Not connected yet')).toBeInTheDocument()
  })

  it('closes with Escape and gives the focus back', async () => {
    mockKey({ created_at: null, used_at: null })
    const user = await openPanel()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Connect MCP' })).toHaveFocus())
  })
})
