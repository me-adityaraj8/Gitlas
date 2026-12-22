import { describe, expect, it } from 'vitest'

import { layoutArchitecture } from './archLayout'
import { buildGraph } from './graph'
import type { FileRole } from './types'

const file = (path: string, imports: string[] = [], role: FileRole = 'library') => ({ path, role, imports })
const none = () => false

// Enough files that single files would not fit, so folders are drawn.
const many = (folder: string, target: string) =>
  Array.from({ length: 7 }, (_, n) => file(`${folder}/${n}.py`, [target]))

describe('architecture diagram', () => {
  const graph = buildGraph([
    ...many('pages', 'lib/api.py'),
    ...many('widgets', 'lib/api.py'),
    file('pages/home.py', ['widgets/0.py']),
    file('lib/api.py'),
    file('docs/build.py'),
  ])

  it('puts a folder above the ones it imports and counts the imports', () => {
    const diagram = layoutArchitecture(graph, none)
    const top = (name: string) => diagram.blocks.find((block) => block.name === name)!.y
    expect(diagram.unit).toBe('folder')
    expect(top('pages')).toBeLessThan(top('widgets'))
    expect(top('widgets')).toBeLessThan(top('lib'))
    expect(diagram.flows.find((flow) => flow.from === 'pages' && flow.to === 'lib')?.imports).toBe(7)
    expect(diagram.blocks.find((block) => block.name === 'lib')?.keyFiles).toEqual([['lib/api.py', 14]])
    expect(diagram.islands).toEqual([{ name: 'docs', files: 1 }])
  })

  it('never puts two blocks of a row on top of each other', () => {
    const { blocks, width } = layoutArchitecture(graph, none)
    for (const block of blocks) {
      expect(block.x).toBeGreaterThanOrEqual(0)
      expect(block.x + 184).toBeLessThanOrEqual(width)
      const beside = blocks.filter((other) => other !== block && other.y === block.y)
      for (const other of beside) expect(Math.abs(other.x - block.x)).toBeGreaterThanOrEqual(184)
    }
  })

  it('draws single files when the repository is small', () => {
    const small = buildGraph([
      file('index.js', ['lib/app.js']),
      file('lib/app.js', ['lib/view.js']),
      file('lib/view.js'),
    ])
    const diagram = layoutArchitecture(small, none)
    expect(diagram.unit).toBe('file')
    expect(diagram.blocks.map((block) => block.name)).toEqual(['index.js', 'lib/app.js', 'lib/view.js'])
  })

  it('marks one arrow as going back when two parts import each other', () => {
    const cycle = buildGraph([file('a/x.py', ['b/y.py']), file('a/z.py', ['b/y.py']), file('b/y.py', ['a/x.py'])])
    const { flows } = layoutArchitecture(cycle, none)
    expect(flows.filter((flow) => flow.back)).toHaveLength(1)
  })

  it('leaves skipped files out, and copes when nothing is left', () => {
    const skipped = layoutArchitecture(graph, (path) => path.startsWith('pages/'))
    expect(skipped.blocks.map((block) => block.name)).not.toContain('pages')
    expect(layoutArchitecture(graph, () => true)).toMatchObject({ blocks: [], flows: [], islands: [] })
  })
})
