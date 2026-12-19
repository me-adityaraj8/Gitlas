import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CodeView } from './CodeView'

const CODE = 'a = 1\nb = 2\nc = 3\nd = 4\n'

function row(container: HTMLElement, line: number) {
  return container.querySelector(`[data-line="${line}"]`)
}

describe('CodeView', () => {
  it('numbers lines from the given first line', () => {
    const { container } = render(<CodeView code={CODE} language="python" firstLine={10} />)
    expect(row(container, 10)).toHaveTextContent('a = 1')
    expect(row(container, 13)).toHaveTextContent('d = 4')
    expect(row(container, 14)).toBeNull() // the trailing newline adds no empty line
  })

  it('highlights a range and marks matched lines', () => {
    const { container } = render(
      <CodeView code={CODE} language="python" highlight={{ start: 2, end: 3 }} marked={[4]} />,
    )
    expect(row(container, 1)).not.toHaveClass('line-highlight')
    expect(row(container, 2)).toHaveClass('line-highlight')
    expect(row(container, 3)).toHaveClass('line-highlight')
    expect(row(container, 4)).toHaveClass('line-marked')
  })

  it('reports clicks on line numbers', async () => {
    const onLineClick = vi.fn()
    const { container } = render(<CodeView code={CODE} language="python" onLineClick={onLineClick} />)
    await userEvent.click(row(container, 3)!.firstElementChild!)
    expect(onLineClick).toHaveBeenCalledWith(3, expect.anything())
  })
})
