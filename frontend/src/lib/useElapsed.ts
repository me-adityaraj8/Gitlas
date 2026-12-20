import { useEffect, useState } from 'react'

// Custom hook: `running` true hone ke baad kitne second hue, har second update karta hai. Lambe
// kaam (jawab aana, wiki likhna) ke time "12 s" jaisa timer dikhane ke liye.
/** Whole seconds since `running` became true; back to 0 whenever it starts or stops. */
export function useElapsed(running: boolean): number {
  const [seconds, setSeconds] = useState(0)
  const [wasRunning, setWasRunning] = useState(running)

  // Reset while rendering when `running` flips (React's pattern for state that follows a prop).
  if (running !== wasRunning) {
    setWasRunning(running)
    setSeconds(0)
  }

  useEffect(() => {
    if (!running) return
    const started = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [running])

  return seconds
}
