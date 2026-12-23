/**
 * The rest of the app, as insets on one chart sheet. Each holds what Gitlas really
 * returned for Flask; only the note is written for this page.
 */
import { Lock, Search } from 'lucide-react'
import type { ReactNode } from 'react'

import { CodeView } from '../../components/CodeView'
import { Markdown } from '../../components/Markdown'
import { PathLabel } from '../../components/ui'
import examples from '../../data/flaskExamples.json'
import { lineRange } from '../../lib/format'
import type { Citation } from '../../lib/types'
import { sourceLabel } from '../../lib/wiki'
import { flaskSource } from './flask'

const NOTE = `Request order so far:
1. preprocess_request
2. dispatch_request
3. finalize_request

A before_request function can end the request early by returning something. The view then never runs.

Reread app.py 1409-1439 before touching the auth check.`

// Sheet ka ek hissa: upar chhota title aur ek line, neeche asli content.
function Inset({
  title,
  text,
  className = '',
  children,
}: {
  title: string
  text: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`min-w-0 bg-canvas p-6 sm:p-8 ${className}`}>
      <h3 className="text-[20px]">{title}</h3>
      <p className="mt-1.5 max-w-[34rem] text-[15px] text-ink-muted">{text}</p>
      <div className="mt-6">{children}</div>
    </section>
  )
}

// Citation ko GitHub pe usi commit ki lines ka link banata hai. Yahan code dikhane ki jagah nahi hai,
// par reference phir bhi jaancha ja sakta hai.
export function SourceChip({ citation }: { citation: Citation }) {
  return (
    <a
      href={flaskSource(citation.path, citation.start_line, citation.end_line)}
      target="_blank"
      rel="noreferrer noopener"
      title={`${citation.path} ${lineRange(citation.start_line, citation.end_line)}`}
      className="source-chip"
    >
      {sourceLabel(citation.path, citation.start_line, citation.end_line)}
    </a>
  )
}

// Search ka inset: "before_request" ke pehle teen results, app ke Search page jaise.
function SearchInset() {
  return (
    <>
      <div className="flex h-11 items-center gap-3 rounded-lg border border-line-strong bg-panel px-3.5 font-mono text-[14px]">
        <Search className="size-4 text-ink-faint" aria-hidden="true" />
        before_request
      </div>
      <ul className="mt-3 space-y-3">
        {examples.search.map((result) => (
          <li key={result.path} className="overflow-hidden rounded-lg border border-line">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line bg-panel/60 px-4 py-2 text-[13px]">
              <PathLabel path={result.path} />
              <span className="text-[12px] text-ink-faint">{lineRange(result.start_line, result.end_line)}</span>
            </div>
            <CodeView
              code={result.code}
              language="python"
              firstLine={result.first_line}
              marked={result.marked}
              className="text-[12.5px]"
            />
          </li>
        ))}
      </ul>
    </>
  )
}

// Guide ka inset: "Read these first" ki files, chart pe khinche raaste (route) ki tarah. Yahan order
// ka matlab hai, isliye numbers hain.
function GuideInset() {
  return (
    <ol>
      {examples.guide.map((stop, index) => (
        <li key={stop.path} className="relative flex gap-4 pb-6 last:pb-0">
          {index < examples.guide.length - 1 && (
            <span
              className="absolute top-7 bottom-0 left-[13px] border-l-2 border-dashed border-accent/60"
              aria-hidden="true"
            />
          )}
          <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-accent font-mono text-[12px] font-semibold text-accent">
            {index + 1}
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-[14px] font-medium">
              <PathLabel path={stop.path} />
            </p>
            <div className="mt-0.5 text-[14px] text-ink-muted">
              <Markdown className="[&_code]:font-mono [&_code]:text-[0.92em]">{stop.why}</Markdown>
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}

// Explain ka inset: ek file ke baare mein poocha gaya sawaal aur Gitlas ka jawab.
function ExplainInset() {
  const { question, text, sources } = examples.explain
  return (
    <>
      <p className="text-[15px] font-semibold">{question}</p>
      <div className="mt-3 text-[14px]">
        <Markdown citations={sources} renderCitation={(citation) => <SourceChip citation={citation} />}>
          {text.replace('### What it does\n', '')}
        </Markdown>
      </div>
    </>
  )
}

// Notes ka inset: app ke Notes page jaisa box.
function NotesInset() {
  return (
    <div className="rounded-lg border border-line-strong bg-panel/50">
      <p className="p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap">{NOTE}</p>
      <p className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-[12.5px] text-ink-muted">
        <Lock className="size-3.5" aria-hidden="true" />
        Only your account can see this
      </p>
    </div>
  )
}

// Poori sheet: ek hi frame mein chaar alag naap ke insets, jaise chart ke kone mein bandargaah ke
// bade naksho hote hain. Beech ki lines grid ke 1px gap se banti hain.
export function Insets() {
  return (
    <div className="neatline">
      <div className="grid gap-px border border-frame bg-line-strong lg:grid-cols-12">
        <Inset
          title="Search"
          text="Find a name, a word or an error message, and read the lines around it."
          className="lg:col-span-7"
        >
          <SearchInset />
        </Inset>
        <Inset
          title="Newcomer’s guide"
          text="What the project does, how to run it, and which files to read first."
          className="lg:col-span-5"
        >
          <GuideInset />
        </Inset>
        <Inset
          title="Explain"
          text="Ask about the file you picked, in a panel beside the map."
          className="lg:col-span-7"
        >
          <ExplainInset />
        </Inset>
        <Inset title="Notes" text="Keep what you learn next to the code." className="lg:col-span-5">
          <NotesInset />
        </Inset>
      </div>
    </div>
  )
}
