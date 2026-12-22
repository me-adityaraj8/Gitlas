/** Full screen for one part of a page. */
import { useEffect, useRef, useState } from 'react'

// Page ke ek hisse ko poori screen pe dikhata hai. Pehle use poori window pe phailate hain (CSS se),
// phir browser ka asli full screen maangte hain. iPhone jaise browser mana kar dein toh bhi pehla
// wala kaam karta hai. Esc dono mein bahar le aata hai.
export function useFullScreen() {
  const box = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)

  useEffect(() => {
    if (!full) return
    // Browser ka full screen kisi bhi tareeke se band ho (Esc, F11), toh page bhi wapas normal ho.
    function onChange() {
      if (!document.fullscreenElement) setFull(false)
    }
    // Asli full screen na mila ho toh Esc khud sambhalna padta hai.
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setFull(false)
    }
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      document.removeEventListener('keydown', onKey)
    }
  }, [full])

  // Button isi ko bulata hai: full screen mein jao, ya bahar aao.
  function toggle() {
    if (full && document.fullscreenElement) void document.exitFullscreen()
    if (!full) box.current?.requestFullscreen?.().catch(() => {}) // refused: filling the window is enough
    setFull(!full)
  }

  return { box, full, toggle }
}
