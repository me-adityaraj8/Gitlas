/**
 * Light or dark. The choice lives on <html data-theme>, where index.css reads it.
 * index.html sets it before the first paint: a saved choice, or else the system's.
 */
import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'gitlas.theme'
const listeners = new Set<() => void>()

// Abhi kaunsa theme laga hai, seedha <html data-theme> se padhta hai. Sach ek hi jagah rehta hai.
function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

// Theme badalta hai, agli baar ke liye yaad rakhta hai, aur jo components theme pe nirbhar hain
// (diagrams, contour art) unhe batata hai.
export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  localStorage.setItem(STORAGE_KEY, theme)
  listeners.forEach((listener) => listener())
}

// Component ko theme badalne ki khabar ke liye jodta hai, aur unmount pe hata deta hai.
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Component mein current theme deta hai aur badalne pe use dobara render karwata hai. Zyada tar
// rang CSS se khud badal jaate hain; yeh sirf wahan chahiye jahan JS rang chunta hai.
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme)
}
