import { describe, expect, it } from 'vitest'

import { matchesQuery, rankPaths } from './match'

describe('matching', () => {
  it('needs every word of the query', () => {
    expect(matchesQuery('Add a repository', 'add repo')).toBe(true)
    expect(matchesQuery('Add a repository', 'add file')).toBe(false)
    expect(matchesQuery('anything', '')).toBe(true)
  })

  it('ranks file-name matches above folder matches', () => {
    const files = ['auth/views.py', 'app/auth.py', 'app/authentication.py', 'README.md'].map(
      (path) => ({ path }),
    )
    expect(rankPaths(files, 'auth').map((file) => file.path)).toEqual([
      'app/auth.py',
      'app/authentication.py',
      'auth/views.py',
    ])
    expect(rankPaths(files, '  ')).toEqual([])
  })
})
