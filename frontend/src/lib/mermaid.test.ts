import { describe, expect, it, vi } from 'vitest'

import { drawDiagram, quoteLabels } from './mermaid'

// The real library needs a browser. Like the real one, this one refuses "(" in an unquoted label.
const library = vi.hoisted(() => ({
  initialize: vi.fn(),
  parse: vi.fn(async (code: string) => {
    if (/\[[^"\]]*\(/.test(code)) throw new Error('Expected label text')
  }),
  render: vi.fn(async (_id: string, code: string) => ({ svg: `<svg>${code}</svg>` })),
}))
vi.mock('mermaid', () => ({ default: library }))

describe('quoteLabels', () => {
  // From real wiki pages: Mermaid refused each of these.
  it.each([
    ['A[Start] --> B[readCommands()]', 'A["Start"] --> B["readCommands()"]'],
    ['C[Parser.error() -> CommandError]', 'C["Parser.error() -> CommandError"]'],
    ['F[Return {name, template}]', 'F["Return {name, template}"]'],
    ['I --> J[Prints [PONYTAIL] tag]', 'I --> J["Prints [PONYTAIL] tag"]'],
    ['B --> D[--identifier] --> E[f(x)]', 'B --> D["--identifier"] --> E["f(x)"]'],
    ['A[Runs "flask <name>"]', 'A["Runs #quot;flask #lt;name>#quot;"]'],
    ['C{Valid (y/n)?} -->|yes (y)| D(Go (now))', 'C{"Valid (y/n)?"} -->|"yes (y)"| D("Go (now)")'],
  ])('puts quotes around the labels of %s', (line, quoted) => {
    expect(quoteLabels(`flowchart TD\n  ${line}`)).toBe(`flowchart TD\n  ${quoted}`)
  })

  it.each([
    'flowchart TD\n  A["f(x) - y"] -->|"a (b)"| B["two<br/>lines"]',
    'graph LR\n  A[(Data)] --> B([Start]) --> C((End)) --> D[[Sub]] --> E{{Six}} --> F[/In/]',
    'flowchart TD\n  subgraph Signer\n  A --> B\n  end\n  style A fill:#f9f,stroke:#333',
    'sequenceDiagram\n  A->>B: load(x)',
  ])('leaves a diagram that needs no quotes as it is', (code) => {
    expect(quoteLabels(code)).toBe(code)
  })
})

describe('drawDiagram', () => {
  it('draws a diagram whose labels miss their quotes', async () => {
    expect(await drawDiagram('flowchart TD\n  A[load(x)] --> B', 'light')).toBe(
      '<svg>flowchart TD\n  A["load(x)"] --> B</svg>',
    )
  })

  it('still rejects what is no diagram', async () => {
    await expect(drawDiagram('classDiagram\n  A[load(x)]', 'light')).rejects.toThrow()
  })
})
