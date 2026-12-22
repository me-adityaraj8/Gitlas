import { describe, expect, it } from 'vitest'

import { buildGraph } from './graph'
import { boundsOf, connectCards, placeCards, planDependencies, planImpact, planOverview } from './mapLayout'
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

describe('filtering the map by role', () => {
  it('keeps the chosen file and drops the rest of the other roles', () => {
    const plan = planDependencies(GRAPH, 'app/loans.py', 'tests')
    expect(plan.columns).toEqual([['tests/test_loans.py'], ['app/loans.py']])
    expect(plan.links).toEqual([['tests/test_loans.py', 'app/loans.py']])
  })

  it('shows only that role in the overview', () => {
    expect(planOverview(GRAPH, 'tests').columns.flat()).toEqual(['tests/test_loans.py'])
  })
})

describe('placing and connecting cards', () => {
  const plan = planDependencies(GRAPH, 'app/loans.py')
  const cards = placeCards(plan)

  it('places one card per folder in a column and draws one curve per link', () => {
    expect(cards.map((card) => card.folder)).toEqual(['app', 'tests', 'app', 'db'])
    expect(connectCards(cards, plan.links, new Set())).toHaveLength(3)
  })

  it('merges the links of a collapsed folder into one curve', () => {
    const core = buildGraph([file('core.py'), file('ui/a.py', ['core.py']), file('ui/b.py', ['core.py'])])
    const corePlan = planDependencies(core, 'core.py')
    const curves = connectCards(placeCards(corePlan), corePlan.links, new Set(['0:ui']))
    expect(curves).toHaveLength(1)
    expect(curves[0].ends).toHaveLength(2)
  })

  it('redraws a curve from where a card was moved to', () => {
    const moved = cards.map((card) => (card.folder === 'db' ? { ...card, y: card.y + 90 } : card))
    const before = connectCards(cards, plan.links, new Set())
    const after = connectCards(moved, plan.links, new Set())
    expect(after.filter((curve, i) => curve.d !== before[i].d)).toHaveLength(1)
    expect(boundsOf(moved, new Set()).height).toBeGreaterThan(0)
  })
})
