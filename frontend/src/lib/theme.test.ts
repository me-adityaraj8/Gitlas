import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { setTheme, useTheme } from './theme'

describe('theme', () => {
  afterEach(() => delete document.documentElement.dataset.theme)

  it('switches the page, tells components, and remembers the choice', () => {
    const { result } = renderHook(() => useTheme())
    expect(result.current).toBe('light')

    act(() => setTheme('dark'))

    expect(result.current).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('gitlas.theme')).toBe('dark')
  })
})
