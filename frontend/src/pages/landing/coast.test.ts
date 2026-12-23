import { describe, expect, it } from 'vitest'

import { linesOf, spread } from './coast'

describe('linesOf', () => {
  it('puts the owner above the name, from a name or any GitHub link', () => {
    expect(linesOf('facebook/react', 'Where to?')).toEqual(['facebook/', 'react'])
    expect(linesOf('https://github.com/pallets/flask/tree/main/src', 'Where to?')).toEqual(['pallets/', 'flask'])
  })

  it('shows what is typed so far, and the question while there is nothing', () => {
    expect(linesOf('faceb', 'Where to?')).toEqual(['faceb'])
    expect(linesOf('  ', 'Where to?')).toEqual(['Where to?'])
    expect(linesOf('x'.repeat(60), 'Where to?')[0]).toHaveLength(24)
  })
})

describe('spread', () => {
  it('measures how far every point is from the nearest letter', () => {
    const size = 21
    const away = new Float32Array(size * size).fill(Infinity)
    away[10 * size + 10] = 0 // one point of land, in the middle
    spread(away, size)

    for (const [x, y] of [[10, 10], [14, 10], [10, 3], [13, 14], [4, 6], [17, 16]]) {
      const exact = Math.hypot(x - 10, y - 10)
      expect(Math.abs(away[y * size + x] - exact)).toBeLessThanOrEqual(exact * 0.05)
    }
  })
})
