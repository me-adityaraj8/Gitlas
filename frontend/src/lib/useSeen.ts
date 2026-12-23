import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

// Element pehli baar screen pe aaya ya nahi (`part` = kitna hissa dikhna chahiye). Jo cheez dikhte
// hue banti hai woh isse pata karti hai ki kab shuru kare, warna koi use bante hue dekh nahi paata.
export function useSeen(element: RefObject<Element | null>, part = 0.4): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (seen || !element.current) return
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setSeen(true),
      { threshold: part },
    )
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [element, part, seen])
  return seen
}
