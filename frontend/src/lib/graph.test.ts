import { describe, expect, it } from 'vitest'

import { buildGraph, dependenciesOf, impactOf, mostImported } from './graph'
import type { GraphFile } from './types'

// The storefront from Storm's example: checkout reaches the products only through the cart.
const FILES: GraphFile[] = [
  { path: 'app/page.tsx', role: 'routes', imports: ['lib/products.ts', 'components/card.tsx'] },
  { path: 'app/checkout/page.tsx', role: 'routes', imports: ['lib/cart.ts'] },
  { path: 'components/card.tsx', role: 'components', imports: ['lib/products.ts', 'lib/format.ts'] },
  { path: 'lib/cart.ts', role: 'library', imports: ['lib/products.ts'] },
  { path: 'lib/products.ts', role: 'library', imports: ['lib/format.ts', 'gone.ts'] },
  { path: 'lib/format.ts', role: 'library', imports: [] },
]

describe('import graph', () => {
  const graph = buildGraph(FILES)

  it('builds the reverse links and ignores imports of unknown files', () => {
    expect(graph.importedBy.get('lib/products.ts')).toEqual([
      'app/page.tsx',
      'components/card.tsx',
      'lib/cart.ts',
    ])
    expect(graph.importedBy.has('gone.ts')).toBe(false)
  })

  it('finds direct and indirect impact, each file once', () => {
    expect(impactOf(graph, 'lib/products.ts')).toEqual([
      { path: 'app/page.tsx', depth: 1, via: null },
      { path: 'components/card.tsx', depth: 1, via: null },
      { path: 'lib/cart.ts', depth: 1, via: null },
      { path: 'app/checkout/page.tsx', depth: 2, via: 'lib/cart.ts' },
    ])
    expect(impactOf(graph, 'app/checkout/page.tsx')).toEqual([])
  })

  it('follows imports down the chain', () => {
    expect(dependenciesOf(graph, 'app/checkout/page.tsx')).toEqual([
      { path: 'lib/cart.ts', depth: 1, via: null },
      { path: 'lib/products.ts', depth: 2, via: 'lib/cart.ts' },
      { path: 'lib/format.ts', depth: 3, via: 'lib/products.ts' },
    ])
  })

  it('survives import cycles', () => {
    const cyclic = buildGraph([
      { path: 'a.ts', role: 'library', imports: ['b.ts'] },
      { path: 'b.ts', role: 'library', imports: ['a.ts'] },
    ])
    expect(impactOf(cyclic, 'a.ts')).toEqual([{ path: 'b.ts', depth: 1, via: null }])
  })

  it('ranks the most imported files', () => {
    expect(mostImported(graph, 2)).toEqual([
      { path: 'lib/products.ts', count: 3 },
      { path: 'lib/format.ts', count: 2 },
    ])
  })
})
