import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Markdown } from './Markdown'

const CITATIONS = [{ id: 'S1', path: 'app/auth.py', start_line: 3, end_line: 9, symbol: null }]

describe('Markdown', () => {
  it('turns citations into buttons that open the source', async () => {
    const onCite = vi.fn()
    render(
      <Markdown citations={CITATIONS} onCite={onCite}>
        {'Tokens are checked in `verify_token` [S1].'}
      </Markdown>,
    )
    const chip = screen.getByRole('button', { name: 'Source 1: app/auth.py L3–9' })
    expect(chip).toHaveTextContent('1')
    await userEvent.click(chip)
    expect(onCite).toHaveBeenCalledWith(CITATIONS[0])
  })

  it('drops markers that have no citation', () => {
    render(<Markdown citations={CITATIONS}>{'Made up [S7].'}</Markdown>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText(/Made up/)).toBeInTheDocument()
  })

  it('does not render raw HTML from the model', () => {
    const { container } = render(<Markdown>{'Hello <img src="x" onerror="alert(1)"> world'}</Markdown>)
    expect(container.querySelector('img')).toBeNull()
  })

  it('shows names without the markup that Python docs put around them', () => {
    const { container } = render(
      <Markdown>
        {'A :class:`Signer` has :py:meth:`~flask.Flask.run`.\n\n```\n:class:`Signer`\n```'}
      </Markdown>,
    )
    expect(container.querySelector('p')).toHaveTextContent('A Signer has run.')
    expect(container.querySelector('.code-block')).toHaveTextContent(':class:`Signer`') // code is quoted as it is
  })

  it('renders fenced code with syntax highlighting', () => {
    const { container } = render(<Markdown>{'```python\nx = 1\n```'}</Markdown>)
    expect(container.querySelector('.code-block [data-line="1"]')).toHaveTextContent('x = 1')
  })
})
