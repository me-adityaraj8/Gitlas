import { describe, expect, it } from 'vitest'

import { depthOf, rankIssues, safeStarts } from './firstIssues'
import { buildGraph } from './graph'
import type { FileRole, FirstIssue, GraphFile } from './types'

const file = (path: string, imports: string[] = [], role: FileRole = 'library'): GraphFile => ({
  path,
  role,
  imports,
})
const issue = (number: number, ...paths: string[]): FirstIssue => ({
  number,
  title: `Issue ${number}`,
  author: 'ada',
  html_url: `https://github.com/octo/shop/issues/${number}`,
  labels: [],
  comments: 0,
  created_at: '2026-12-20T10:00:00Z',
  files: paths.map((path) => ({ path, reason: 'named in the issue' })),
})

const GRAPH = buildGraph([
  file('app/main.py', ['app/orders.py']),
  file('app/orders.py', ['app/db.py', 'app/mail.py']),
  file('app/db.py'),
  file('app/mail.py'),
  file('tests/test_mail.py', ['app/mail.py'], 'tests'),
  file('tests/conftest.py', ['app/db.py'], 'tests'),
])

describe('rankIssues', () => {
  it('puts the issue with the least depending on it first and unknown ones last', () => {
    const ranked = rankIssues(GRAPH, [issue(1), issue(2, 'app/mail.py'), issue(3, 'app/main.py'), issue(4, 'README.md')])
    expect(ranked.map((item) => [item.number, item.reach, item.tests])).toEqual([
      [3, 0, 0],
      [2, 3, 1],
      [1, null, 0],
      [4, null, 0],
    ])
  })
})

describe('depthOf', () => {
  it('judges by the share of the repository, with a floor for small ones', () => {
    expect([depthOf(3, 6), depthOf(4, 6), depthOf(11, 6)]).toEqual(['shallow', 'open', 'deep'])
    expect([depthOf(40, 1000), depthOf(200, 1000), depthOf(400, 1000)]).toEqual(['shallow', 'open', 'deep'])
  })
})

describe('safeStarts', () => {
  it('offers only files a real test imports', () => {
    expect(safeStarts(GRAPH)).toEqual([{ path: 'app/mail.py', reach: 3, tests: 1 }])
  })

  it('never offers a file that much of the repository depends on', () => {
    const users = Array.from({ length: 12 }, (_, index) => file(`app/${index}.py`, ['app/core.py']))
    const graph = buildGraph([file('app/core.py'), ...users, file('tests/test_core.py', ['app/core.py'], 'tests')])
    expect(safeStarts(graph)).toEqual([])
  })
})
