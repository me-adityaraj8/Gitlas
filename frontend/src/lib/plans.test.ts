import { describe, expect, it } from 'vitest'

import { FREE_USAGE } from '../test/fixtures'
import { questionsLeftText, resetTime, toMegabytes } from './plans'

describe('plans', () => {
  it('counts questions on Free and credits on Pro', () => {
    expect(questionsLeftText({ ...FREE_USAGE, questions_left: 8 })).toBe(
      '8 of 10 questions left today',
    )
    expect(
      questionsLeftText({
        ...FREE_USAGE,
        plan: 'pro',
        questions_per_day: null,
        credits_used: 360,
        credits_per_month: 1000,
      }),
    ).toBe('640 of 1,000 credits left this month')
  })

  it('tells when a limit resets, in the reader’s own time', () => {
    const now = new Date('2026-12-25T20:00:00Z')
    const midnight = new Date('2026-12-26T00:00:00Z')
    expect(resetTime('day', now)).toBe(
      midnight.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }),
    )
    expect(resetTime('month', now)).toMatch(/^(31 December|1 January)$/)
  })

  it('never shows stored code as nothing', () => {
    expect([0, 20_000, 1_700_000, 100_000_000].map(toMegabytes)).toEqual([0, 1, 2, 100])
  })
})
