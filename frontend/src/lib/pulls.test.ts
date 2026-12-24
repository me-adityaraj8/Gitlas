import { describe, expect, it } from 'vitest'

import { buildGraph } from './graph'
import { planChanges } from './mapLayout'
import { checkPull, parsePull } from './pulls'
import type { FileRole, GraphFile, PullFile } from './types'

const file = (path: string, imports: string[] = [], role: FileRole = 'library'): GraphFile => ({
  path,
  role,
  imports,
})
const change = (path: string, status = 'modified', previous_path: string | null = null): PullFile => ({
  path,
  previous_path,
  status,
  additions: 1,
  deletions: 0,
})

const GRAPH = buildGraph([
  file('app/main.py', ['app/orders.py']),
  file('app/orders.py', ['app/db.py']),
  file('app/db.py'),
  file('app/mail.py'),
  file('tests/test_mail.py', ['app/mail.py'], 'tests'),
  file('tests/test_orders.py', ['app/orders.py'], 'tests'),
])

describe('parsePull', () => {
  it.each([
    ['12', 12],
    [' #12 ', 12],
    ['https://github.com/Octo/Shop/pull/12', 12],
    ['github.com/octo/shop/pull/12/files#diff-1', 12],
  ])('reads %s', (text, number) => {
    expect(parsePull(text, 'octo/shop')).toEqual({ number })
  })

  it('says whose pull request a link is when it is another repository’s', () => {
    expect(parsePull('https://github.com/ada/blog/pull/3', 'octo/shop')).toEqual({
      problem: 'That pull request belongs to ada/blog. This page checks octo/shop.',
    })
  })

  it.each(['', '0', 'fix login', 'https://evil.example/github.com/octo/shop/pull/3'])('refuses "%s"', (text) => {
    expect(parsePull(text, 'octo/shop')).toHaveProperty('problem')
  })
})

describe('checkPull', () => {
  it('follows every changed file at once and lists the tests to rerun', () => {
    const check = checkPull(GRAPH, [
      change('app/db.py'),
      change('tests/test_mail.py'),
      change('README.md'),
      change('app/new.py', 'added'),
    ])
    expect(check.onMap).toEqual(['app/db.py', 'tests/test_mail.py'])
    expect(check.reached.map((item) => [item.path, item.depth])).toEqual([
      ['app/orders.py', 1],
      ['app/main.py', 2],
      ['tests/test_orders.py', 2],
    ])
    expect(check.tests).toEqual(['tests/test_mail.py', 'tests/test_orders.py'])
    expect(check.leftBehind).toEqual([])
  })

  it('leaves test helpers out, unless the tests have no telling names', () => {
    const graph = buildGraph([
      file('app/db.py'),
      file('tests/conftest.py', ['app/db.py'], 'tests'),
      file('tests/test_db.py', ['app/db.py'], 'tests'),
      file('lib/router.js'),
      file('test/routing.js', ['lib/router.js'], 'tests'),
    ])
    expect(checkPull(graph, [change('app/db.py')]).tests).toEqual(['tests/test_db.py'])
    expect(checkPull(graph, [change('lib/router.js')]).tests).toEqual(['test/routing.js'])
  })

  it('warns about a deleted or moved file that is still imported', () => {
    const removed = checkPull(GRAPH, [change('app/db.py', 'removed'), change('tests/test_mail.py', 'removed')])
    expect(removed.leftBehind).toEqual([{ path: 'app/db.py', importers: ['app/orders.py'] }])
    expect(removed.tests).toEqual(['tests/test_orders.py']) // a deleted test can't be rerun

    const moved = checkPull(GRAPH, [change('app/store.py', 'renamed', 'app/db.py'), change('app/orders.py')])
    expect(moved.onMap).toEqual(['app/db.py', 'app/orders.py'])
    expect(moved.leftBehind).toEqual([]) // its only importer is changed too
  })
})

describe('planChanges', () => {
  it('puts every changed file in the first column', () => {
    const plan = planChanges(GRAPH, ['app/db.py', 'app/mail.py'])
    expect(plan.columns).toEqual([
      ['app/db.py', 'app/mail.py'],
      ['app/orders.py', 'tests/test_mail.py'],
      ['app/main.py', 'tests/test_orders.py'],
    ])
    expect(plan.links).toContainEqual(['app/mail.py', 'tests/test_mail.py'])
  })
})
