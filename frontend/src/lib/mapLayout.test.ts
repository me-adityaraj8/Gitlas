import { describe, expect, it } from 'vitest'

import { buildGraph } from './graph'
import { drawMap, planDependencies, planImpact, planOverview } from './mapLayout'
import type { FileRole, GraphFile } from './types'

const file = (path: string, imports: string[] = [], role: FileRole = 'library'): GraphFile => ({
  path,
  role,
  imports,
})

const GRAPH = buildGraph([
  file('app/main.py', ['app/loans.py']),
  file('app/loans.py', ['db/session.py', 'missing.py']),
  file('db/session.py'),
  file('tests/test_loans.py', ['app/loans.py'], 'tests'),
])

describe('map plans', () => {
  it('puts importers on the left of a file and its imports on the right', () => {
    const plan = planDependencies(GRAPH, 'app/loans.py')
    expect(plan.columns).toEqual([
      ['app/main.py', 'tests/test_loans.py'],
      ['app/loans.py'],
      ['db/session.py'],
    ])
    expect(plan.links).toContainEqual(['app/loans.py', 'db/session.py'])
  })

  it('spreads a change from left to right, one step per column', () => {
    const plan = planImpact(GRAPH, 'db/session.py')
    expect(plan.columns).toEqual([
      ['db/session.py'],
      ['app/loans.py'],
      ['app/main.py', 'tests/test_loans.py'],
    ])
  })

  it('leaves tests out of the overview and counts them as hidden', () => {
    const plan = planOverview(GRAPH)
    expect(plan.columns).toEqual([['app/main.py'], ['app/loans.py'], ['db/session.py']])
    expect(plan.hidden).toBe(1)
  })

  it('finishes when files import each other', () => {
    const cycle = buildGraph([file('a.py', ['b.py']), file('b.py', ['a.py'])])
    expect(planOverview(cycle).columns.flat().sort()).toEqual(['a.py', 'b.py'])
    const plan = planDependencies(cycle, 'a.py')
    expect(plan.columns).toEqual([['b.py'], ['a.py']])
    expect(plan.links).toHaveLength(2)
  })

  it('trims long columns and drops links to the files left out', () => {
    const users = Array.from({ length: 14 }, (_, i) => file(`use${i}.py`, ['core.py']))
    const plan = planDependencies(buildGraph([file('core.py'), ...users]), 'core.py')
    expect(plan.hidden).toBe(4)
    expect(plan.links).toHaveLength(10)
  })
})

describe('drawMap', () => {
  it('draws one card per folder in a column and one curve per link', () => {
    const drawing = drawMap(planDependencies(GRAPH, 'app/loans.py'))
    expect(drawing.cards.map((card) => card.folder)).toEqual(['app', 'tests', 'app', 'db'])
    expect(drawing.curves).toHaveLength(3)
    expect(drawing.width).toBeGreaterThan(0)
  })
})
