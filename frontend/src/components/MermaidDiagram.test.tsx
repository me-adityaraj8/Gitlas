import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { MermaidDiagram } from './MermaidDiagram'

// The real library needs a browser's text measuring; here drawing is faked.
vi.mock('../lib/mermaid', () => ({
  drawnDiagrams: new Map<string, string>(),
  drawDiagram: vi.fn(async (code: string) => {
    if (code.includes('oops')) throw new Error('Parse error')
    return '<svg data-testid="drawn"><text>a to b</text></svg>'
  }),
}))

describe('MermaidDiagram', () => {
  it('draws a valid diagram', async () => {
    render(<MermaidDiagram code={'flowchart LR\n  a --> b'} />)
    expect(screen.getByRole('status')).toHaveTextContent('Drawing the diagram')
    expect(await screen.findByTestId('drawn')).toBeInTheDocument()
  })

  it('shows the source when the diagram is invalid', async () => {
    render(<MermaidDiagram code={'flowchart oops'} />)
    expect(await screen.findByText(/couldn.t be drawn/)).toBeInTheDocument()
    expect(screen.getByText('flowchart oops')).toBeInTheDocument()
  })
})
