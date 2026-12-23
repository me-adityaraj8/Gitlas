import { describe, expect, it } from 'vitest'

import { ApiError, shouldRetry } from './api'

describe('shouldRetry', () => {
  it('waits for a sleeping server that gives no answer', () => {
    const noAnswer = new ApiError(0, 'Could not reach Gitlas.')
    expect([0, 1, 2, 3, 4].map((failures) => shouldRetry(failures, noAnswer))).toEqual([
      true,
      true,
      true,
      true,
      false,
    ])
  })

  it('tries a server error once more and never repeats a refused request', () => {
    expect(shouldRetry(0, new ApiError(500, 'x'))).toBe(true)
    expect(shouldRetry(1, new ApiError(500, 'x'))).toBe(false)
    expect(shouldRetry(0, new ApiError(401, 'x'))).toBe(false)
  })
})
