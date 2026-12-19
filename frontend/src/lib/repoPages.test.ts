import { describe, expect, it } from 'vitest'

import { fileLink, parseLines } from './repoPages'

describe('repository links', () => {
  it('parses line ranges from the URL', () => {
    expect(parseLines('12-20')).toEqual({ start: 12, end: 20 })
    expect(parseLines('7')).toEqual({ start: 7, end: 7 })
    expect(parseLines('20-12')).toBeNull()
    expect(parseLines('0')).toBeNull()
    expect(parseLines('abc')).toBeNull()
    expect(parseLines(null)).toBeNull()
  })

  it('builds file explorer links', () => {
    expect(fileLink(3, 'lib/a b.js')).toBe('/repos/3/files?path=lib%2Fa+b.js')
    expect(fileLink(3, 'x.py', 4, 9)).toBe('/repos/3/files?path=x.py&lines=4-9')
    expect(fileLink(3, 'x.py', 4, 4)).toBe('/repos/3/files?path=x.py&lines=4')
  })
})
