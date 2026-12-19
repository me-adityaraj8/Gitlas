import { describe, expect, it } from 'vitest'

import { citedFiles, linkCitations } from './citations'

describe('citations', () => {
  it('links markers in prose but leaves code untouched', () => {
    const answer = 'See [S1] and `items[S2]`.\n\n```py\nx = d[S3]\n```\nAlso [S4][S5].'
    expect(linkCitations(answer)).toBe(
      'See [S1](cite:S1) and `items[S2]`.\n\n```py\nx = d[S3]\n```\nAlso [S4](cite:S4)[S5](cite:S5).',
    )
  })

  it('lists each cited file once, in first-seen order', () => {
    const cite = (id: string, path: string) => ({ id, path, start_line: 1, end_line: 2 })
    const files = citedFiles([cite('S1', 'b.py'), cite('S2', 'a.py'), cite('S3', 'b.py')])
    expect(files.map((file) => [file.path, file.citation.id])).toEqual([
      ['b.py', 'S1'],
      ['a.py', 'S2'],
    ])
  })
})
