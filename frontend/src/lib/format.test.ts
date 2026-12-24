import { describe, expect, it } from 'vitest'

import { dailyResetTime, formatBytes, githubLines, lineRange, relativeTime, shortSha } from './format'

describe('format helpers', () => {
  it('says how long ago something happened', () => {
    const now = Date.parse('2026-12-19T12:00:00Z')
    expect(relativeTime('2026-12-19T11:59:40Z', now)).toBe('just now')
    expect(relativeTime('2026-12-19T11:30:00Z', now)).toBe('30 min ago')
    expect(relativeTime('2026-12-19T09:00:00Z', now)).toBe('3 h ago')
    expect(relativeTime('2026-12-16T12:00:00Z', now)).toBe('3 d ago')
  })

  it('formats line ranges, sizes and commits', () => {
    expect(lineRange(4, 4)).toBe('L4')
    expect(lineRange(4, 9)).toBe('L4–9')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(13_900)).toBe('13.6 KB')
    expect(shortSha('c0ffee0123')).toBe('c0ffee0')
  })

  it('links to exact lines on GitHub at the indexed commit', () => {
    expect(githubLines('https://github.com/o/r', 'abc', 'src/my file.ts', 3, 7)).toBe(
      'https://github.com/o/r/blob/abc/src/my%20file.ts#L3-L7',
    )
    expect(githubLines('https://github.com/o/r', null, 'a.py', 5)).toBe(
      'https://github.com/o/r/blob/HEAD/a.py#L5',
    )
  })
})

describe('dailyResetTime', () => {
  it('gives the next midnight UTC in local time', () => {
    const local = new Date('2026-12-26T00:00:00Z')
    const expected = local.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
    expect(dailyResetTime(new Date('2026-12-25T18:00:00Z'))).toBe(expected)
  })
})
