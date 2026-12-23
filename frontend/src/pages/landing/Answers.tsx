/**
 * Three questions Gitlas answered about Flask, beside the code each answer is based on.
 * The answers are cut for length but not reworded; choosing a number opens its lines.
 */
import { useState } from 'react'

import { CodeView } from '../../components/CodeView'
import { Markdown } from '../../components/Markdown'
import { PathLabel } from '../../components/ui'
import examples from '../../data/flaskExamples.json'
import { lineRange } from '../../lib/format'

const ANSWERS = examples.answers

// Left mein sawaal: ek khula rehta hai aur uska jawab neeche dikhta hai. Right mein us number ki
// lines jo jawab mein chuna gaya hai, isliye padhne wala har baat khud jaanch sakta hai.
export function Answers() {
  const [open, setOpen] = useState(0)
  const [number, setNumber] = useState('S1')
  const { sources } = ANSWERS[open]
  const source = sources.find((item) => item.id === number) ?? sources[0]

  // Naya sawaal kholta hai aur uske pehle source pe wapas aata hai.
  function choose(index: number) {
    setOpen(index)
    setNumber('S1')
  }

  return (
    <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
      <div className="lg:min-h-[39rem]">
        {ANSWERS.map((item, index) => (
          <div key={item.question} className="border-t border-line last:border-b">
            <h3>
              <button
                type="button"
                aria-expanded={index === open}
                onClick={() => choose(index)}
                className={`w-full py-5 text-left text-[21px] leading-snug tracking-[-0.02em] text-balance transition-colors ${
                  index === open ? 'text-ink' : 'text-ink-faint hover:text-ink'
                }`}
              >
                {item.question}
              </button>
            </h3>
            {index === open && (
              <div className="pb-7 text-[15px]">
                <Markdown
                  citations={sources}
                  onCite={(citation) => setNumber(citation.id)}
                  activeCitation={source.id}
                >
                  {item.text}
                </Markdown>
              </div>
            )}
          </div>
        ))}
      </div>

      <figure className="flex min-w-0 flex-col self-start overflow-hidden rounded-xl border border-line-strong bg-panel lg:sticky lg:top-20">
        <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line px-5 py-3.5 text-[13px]">
          <span className="min-w-0">
            <PathLabel path={source.path} />
            <span className="ml-3 font-mono text-ink-muted max-sm:hidden">{source.symbol}</span>
          </span>
          <span className="text-ink-faint">{lineRange(source.start_line, source.end_line)}</span>
        </figcaption>
        <CodeView
          key={`${open}${source.id}`}
          code={source.code}
          language="python"
          firstLine={source.first_line}
          highlight={{ start: source.start_line, end: source.end_line }}
          scrollTo={source.show}
          className="h-[26rem] bg-canvas lg:h-[35rem]"
        />
      </figure>
    </div>
  )
}
