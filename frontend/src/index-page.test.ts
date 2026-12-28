import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import page from '../index.html?raw'

// The script in index.html that recovers a page whose own script or styles didn't load.

const fetchAgain = vi.fn(() => new Promise<Response>(() => {}))

beforeAll(() => {
  localStorage.setItem('gitlas.theme', 'light')
  const script = page.match(/<script>([\s\S]*?)<\/script>/)?.[1]
  new Function(script ?? '')()
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchAgain)
  fetchAgain.mockClear()
  sessionStorage.clear()
})

function failToLoad(element: HTMLElement) {
  document.head.append(element)
  element.dispatchEvent(new Event('error'))
  vi.advanceTimersByTime(1000)
}

it('fetches a missing file past the cache, and gives up after three tries', () => {
  const styles = Object.assign(document.createElement('link'), { href: '/assets/index-1.css' })
  failToLoad(styles)
  expect(fetchAgain).toHaveBeenCalledWith(styles.href, { cache: 'reload' })
  for (let i = 0; i < 5; i++) failToLoad(styles)
  expect(fetchAgain).toHaveBeenCalledTimes(3)
})

it('leaves other errors alone', () => {
  failToLoad(document.createElement('img'))
  window.dispatchEvent(new ErrorEvent('error', { message: 'a mistake in the code' }))
  vi.advanceTimersByTime(1000)
  expect(fetchAgain).not.toHaveBeenCalled()
})
