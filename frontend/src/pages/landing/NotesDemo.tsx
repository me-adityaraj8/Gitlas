/**
 * The Notes section: the app's own logbook, about Flask. It writes itself once it's on
 * screen, so you see files, questions and to-dos being recognised; a click stops that
 * and hands the page over. Nothing typed here is sent or saved.
 */
import { useEffect, useRef, useState } from 'react'

import { Logbook } from '../../components/Logbook'
import examples from '../../data/flaskExamples.json'
import { useSeen } from '../../lib/useSeen'
import { AREAS, PLACES, flaskSource } from './flask'

const PAGE = `# How a session stays signed in
The cookie is made in src/flask/sessions.py, and ctx.py opens it again on the next request.

- [x] Read src/flask/app.py, where a request arrives
- [ ] Compare with tests/test_session_interface.py
How are session cookies signed?`

// Example wala sawaal isi page ke Answers section mein hai, isliye link wahin jaata hai. Visitor ka
// apna sawaal poochne ke liye account chahiye.
function askTo(question: string): string {
  return examples.answers.some((answer) => answer.question === question) ? '#answers' : '/sign-up'
}

// PAGE ko dheere dheere likhta hai jab `start` true ho. Jinhe kam motion chahiye unhe poora page ek
// saath dikhta hai.
function useWriting(start: boolean): string {
  const [length, setLength] = useState(0)
  useEffect(() => {
    if (!start || length >= PAGE.length) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setLength(calm ? PAGE.length : length + 2), calm ? 0 : 32)
    return () => clearTimeout(timer)
  }, [start, length])
  return PAGE.slice(0, length)
}

// Landing page ka logbook. `draft` tab banta hai jab visitor page ko chhoo le; uske baad jo bhi
// likha hai woh visitor ka hai.
export function NotesDemo() {
  const frame = useRef<HTMLDivElement>(null)
  const written = useWriting(useSeen(frame))
  const [draft, setDraft] = useState<string | null>(null)
  const takeOver = () => setDraft((now) => now ?? PAGE)

  return (
    <div ref={frame} className="log-stack" onFocusCapture={takeOver} onPointerDownCapture={takeOver}>
      <Logbook
        name="Flask"
        text={draft ?? written}
        onChange={setDraft}
        files={PLACES}
        areas={AREAS}
        fileTo={(path) => flaskSource(path)}
        askTo={askTo}
        status="Go on, write in it"
      />
    </div>
  )
}
