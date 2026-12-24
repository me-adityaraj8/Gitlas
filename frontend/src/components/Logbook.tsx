/**
 * A page of private notes that reads what you write. You type plain text: files are
 * marked in their folder's colour from the Map, questions and to-dos get a mark in the
 * margin, and all three are gathered beside the page. The Notes page and the front page
 * both show it.
 */
import { AtSign, Check, CircleQuestionMark, Heading, ListTodo, MessageSquareText, Plus } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { ComponentProps, CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router'

import { OTHER_COLOR, shortFolder } from '../lib/areas'
import type { Areas } from '../lib/areas'
import { rankPaths } from '../lib/match'
import { MAX_LENGTH, fileFinder, mentionBefore, readNotes, toggleMark, toggleQuestion, toggleTodo } from '../lib/notes'
import type { NoteLine, NotePart } from '../lib/notes'
import { PathLabel } from './ui'

const TODO_MARK = '- [ ] '

type ColorOf = (path: string) => string

// Line mein likhna kahan se shuru ho: ant se, par sawaal mein "?" se pehle.
function writeAt(line: string): number {
  return line.endsWith('?') ? line.length - 1 : line.length
}

// Poora logbook: upar tools, beech mein likhne ka page, side mein uska index. Text ek hi textarea
// mein hai; uske peeche wahi lines rang ke saath dikhti hain (dekho Line).
export function Logbook({
  name,
  text,
  onChange,
  files,
  areas,
  starters = [],
  status,
  fileTo,
  askTo,
  onSave,
}: {
  /** What the notes are about, e.g. "flask". */
  name: string
  text: string
  onChange: (text: string) => void
  files: { path: string }[]
  /** Folder colours, once they're known. */
  areas: Areas | null
  /** Lines offered in pencil until something else is written. */
  starters?: string[]
  /** Shown at the top right: whether it's saved. */
  status: ReactNode
  fileTo: (path: string) => string
  askTo: (question: string) => string
  /** Cmd+S or Ctrl+S. */
  onSave?: () => void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [caret, setCaret] = useState<number | null>(null)
  const [choice, setChoice] = useState(0)
  const [menuClosed, setMenuClosed] = useState(false)

  const findFile = useMemo(() => fileFinder(files.map((file) => file.path)), [files])
  const lines = useMemo(() => readNotes(text, findFile), [text, findFile])
  // File ke folder ka rang deta hai, wahi jo Map pe hai. Rang pata chalne tak sab grey.
  const colorOf: ColorOf = (path) => areas?.areaOf(path).color ?? OTHER_COLOR

  const current = caret === null ? -1 : text.slice(0, caret).split('\n').length - 1
  const mention = caret === null || menuClosed ? null : mentionBefore(text, caret)
  const found = mention === null ? [] : mention ? rankPaths(files, mention) : files
  const matches = found.slice(0, 6).map((file) => file.path)
  const chosen = Math.min(choice, matches.length - 1)

  // Starters stay in pencil until something of the reader's own is on the page.
  const written = text.split('\n').filter((line) => line.trim())
  const pencilled = written.every((line) => starters.includes(line))
    ? starters.filter((line) => !written.includes(line))
    : []

  // Code se text badalta hai (button, menu, Enter) aur cursor sahi jagah rakhta hai. flushSync
  // isliye ki cursor tabhi rakha ja sakta hai jab naya text textarea mein aa chuka ho.
  function edit(next: string, position: number) {
    if (next.length > MAX_LENGTH) return
    flushSync(() => {
      onChange(next)
      setCaret(position)
      setChoice(0)
    })
    input.current?.focus()
    input.current?.setSelectionRange(position, position)
  }

  // Cursor wali line ko badalta hai, jaise heading, to-do ya sawaal banana. Sawaal mein cursor "?" se
  // pehle rehta hai, taaki seedha likh sako.
  function changeLine(change: (line: string) => string) {
    const at = input.current?.selectionStart ?? text.length
    const start = text.lastIndexOf('\n', at - 1) + 1
    const end = text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at)
    const line = change(text.slice(start, end))
    edit(text.slice(0, start) + line + text.slice(end), start + writeAt(line))
  }

  // Notes ke ant mein nayi line jodta hai. Side ke "Add" buttons yahi karte hain: "@" se files ka
  // menu khulta hai, "?" se sawaal, "- [ ] " se to-do.
  function addLine(line: string) {
    const before = text.trim() ? `${text.trimEnd()}\n` : ''
    setMenuClosed(false)
    edit(before + line, before.length + writeAt(line))
  }

  // "@" likhta hai, jisse files ka menu khulta hai. "File" button yahi karta hai.
  function startMention() {
    const at = input.current?.selectionStart ?? text.length
    const mark = at === 0 || /\s/.test(text[at - 1]) ? '@' : ' @'
    setMenuClosed(false)
    edit(text.slice(0, at) + mark + text.slice(at), at + mark.length)
  }

  // "@app" ki jagah chuni hui file ka poora path likhta hai.
  function insertFile(path: string) {
    if (caret === null || mention === null) return
    const start = caret - mention.length - 1
    edit(`${text.slice(0, start)}${path} ${text.slice(caret)}`, start + path.length + 1)
  }

  // Pencil se likhi starter line ko asli notes mein jodta hai.
  function inkStarter(line: string) {
    const next = text.trim() ? `${text.trimEnd()}\n${line}` : line
    edit(next, next.length)
  }

  // Keyboard: Cmd/Ctrl+S turant save, menu khula ho toh arrows aur Enter se file chunna, aur to-do
  // pe Enter dabane se agla to-do (khaali to-do pe Enter list khatam karta hai). Sawaal mein "?" se
  // pehle Enter dabao toh "?" usi line pe rehta hai.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      onSave?.()
    } else if (matches.length > 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setChoice((chosen + step + matches.length) % matches.length)
    } else if (matches.length > 0 && (event.key === 'Enter' || event.key === 'Tab')) {
      event.preventDefault()
      insertFile(matches[chosen])
    } else if (matches.length > 0 && event.key === 'Escape') {
      setMenuClosed(true)
    } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      const { selectionStart: at, selectionEnd } = event.currentTarget
      const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at)
      if (at !== selectionEnd) return
      if (line.trim() && /^\?(\n|$)/.test(text.slice(at))) {
        event.preventDefault()
        edit(`${text.slice(0, at)}?\n${text.slice(at + 1)}`, at + 2)
        return
      }
      if (!/^- \[[ xX]\] /.test(line)) return
      event.preventDefault()
      if (line.length === TODO_MARK.length) edit(text.slice(0, at - line.length) + text.slice(at), at - line.length)
      else edit(`${text.slice(0, at)}\n${TODO_MARK}${text.slice(at)}`, at + 1 + TODO_MARK.length)
    }
  }

  return (
    <div className="grid gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="log-sheet">
        <div className="flex flex-wrap items-center gap-x-1 border-b border-line-strong px-3 py-2">
          <Tool icon={<Heading />} label="Heading" onClick={() => changeLine((line) => toggleMark(line, '# '))} />
          <Tool icon={<ListTodo />} label="To-do" onClick={() => changeLine((line) => toggleMark(line, TODO_MARK))} />
          <Tool icon={<CircleQuestionMark />} label="Question" onClick={() => changeLine(toggleQuestion)} />
          <Tool icon={<AtSign />} label="File" onClick={startMention} />
          <div className="ml-auto px-2 text-[13px] text-ink-faint" role="status">
            {status}
          </div>
        </div>
        <div className="log-paper flex flex-1 flex-col">
          <div className={`relative ${pencilled.length > 0 ? '' : 'flex-1'}`}>
            {lines.map((line, index) => (
              <Line
                key={index}
                line={line}
                askTo={askTo}
                colorOf={colorOf}
                onToggle={() => onChange(toggleTodo(text, index))}
              >
                {index === current && matches.length > 0 && (
                  <FileMenu paths={matches} chosen={chosen} colorOf={colorOf} onChoose={insertFile} />
                )}
              </Line>
            ))}
            <textarea
              ref={input}
              value={text}
              onChange={(event) => {
                onChange(event.target.value)
                setCaret(event.target.selectionStart)
                setChoice(0)
                setMenuClosed(false)
              }}
              onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
              onBlur={() => setCaret(null)}
              onKeyDown={onKeyDown}
              maxLength={MAX_LENGTH}
              aria-label={`Notes about ${name}`}
              aria-controls={matches.length > 0 ? 'note-files' : undefined}
              aria-activedescendant={matches.length > 0 ? `note-file-${chosen}` : undefined}
              placeholder={`What have you learned about ${name}?`}
              className="log-text log-input"
            />
          </div>
          {pencilled.length > 0 && (
            <>
              <p className="log-text log-line mt-(--rule) text-ink-faint">Or start with one of these:</p>
              {pencilled.map((line) => (
                <button key={line} type="button" onClick={() => inkStarter(line)} className="log-text log-line log-pencil">
                  <span className="log-mark" aria-hidden="true">
                    <Plus className="size-3.5" />
                  </span>
                  <Words parts={readNotes(line, findFile)[0].parts} colorOf={colorOf} />
                </button>
              ))}
              <div className="flex-1 cursor-text" onClick={() => input.current?.focus()} />
            </>
          )}
        </div>
        {text.length > MAX_LENGTH * 0.9 && (
          <p className="border-t border-line px-4 py-2 text-right text-[12px] text-ink-faint tabular-nums">
            {(MAX_LENGTH - text.length).toLocaleString()} characters left
          </p>
        )}
      </div>
      <Index lines={lines} fileTo={fileTo} askTo={askTo} colorOf={colorOf} onAdd={addLine} />
    </div>
  )
}

// Page ke upar ka chhota tool button. onMouseDown roka hai taaki textarea ka cursor na khoye.
function Tool({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-muted hover:bg-raised hover:text-ink [&_svg]:size-3.5"
    >
      {icon}
      {label}
    </button>
  )
}

// Notes ki ek line, rang ke saath. Asli textarea iske bilkul upar hai aur uska text transparent hai,
// isliye dono ka font aur line height same hona zaroori hai (index.css mein .log-text). Margin mein
// sawaal ka "?" ya to-do ka box aata hai.
function Line({
  line,
  askTo,
  colorOf,
  onToggle,
  children,
}: {
  line: NoteLine
  askTo: (question: string) => string
  colorOf: ColorOf
  onToggle: () => void
  children?: ReactNode
}) {
  const isTodo = line.kind === 'todo' || line.kind === 'done'
  return (
    <div className={`log-text log-line log-${line.kind}`}>
      {line.kind === 'question' && (
        <Go to={askTo(line.plain)} className="log-mark log-mark-ask" title="Ask Gitlas this" tabIndex={-1}>
          ?
        </Go>
      )}
      {isTodo && (
        <button
          type="button"
          role="checkbox"
          aria-checked={line.kind === 'done'}
          aria-label={line.plain || 'To-do'}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggle}
          className="log-mark log-mark-todo"
        >
          {line.kind === 'done' && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
        </button>
      )}
      <span aria-hidden="true">
        <span className="log-syntax">{line.mark}</span>
        <span className="log-words">
          <Words parts={line.parts} colorOf={colorOf} />
        </span>
      </span>
      {children}
    </div>
  )
}

// Line ka text, jisme file ke naam apne folder ke rang se highlight hote hain.
function Words({ parts, colorOf }: { parts: NotePart[]; colorOf: ColorOf }) {
  return parts.map((part, index) =>
    part.path ? (
      <mark key={index} className="log-file" style={{ '--tint': colorOf(part.path) } as CSSProperties}>
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  )
}

// "@" likhne pe khulne wala files ka menu, usi line ke neeche jahan likh rahe ho.
function FileMenu({
  paths,
  chosen,
  colorOf,
  onChoose,
}: {
  paths: string[]
  chosen: number
  colorOf: ColorOf
  onChoose: (path: string) => void
}) {
  return (
    <ul
      id="note-files"
      role="listbox"
      aria-label="Files"
      className="absolute top-full right-4 left-(--gutter) z-20 max-w-lg overflow-hidden rounded-lg border border-line-strong bg-panel p-1 text-[13px] leading-normal shadow-lg shadow-black/15"
    >
      {paths.map((path, index) => (
        <li
          key={path}
          id={`note-file-${index}`}
          role="option"
          aria-selected={index === chosen}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChoose(path)}
          className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 hover:bg-raised ${index === chosen ? 'bg-raised' : ''}`}
        >
          <span className="size-2.5 shrink-0 rounded-sm" style={{ background: colorOf(path) }} />
          <PathLabel path={path} />
        </li>
      ))}
    </ul>
  )
}

// Link app ke andar ka ho toh router se khulta hai. Landing page pe GitHub ya usi page ke hisse
// (#answers) ka link hota hai, woh browser khud kholta hai.
function Go({ to, ...props }: ComponentProps<'a'> & { to: string }) {
  if (to.startsWith('/')) return <Link to={to} {...props} />
  const outside = to.startsWith('http') ? { target: '_blank', rel: 'noreferrer noopener' } : {}
  return <a href={to} {...outside} {...props} />
}

const SMALL_BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-panel px-2.5 text-[13px] font-medium text-ink hover:border-ink-faint hover:bg-raised [&_svg]:size-3.5'

// Page ke side ka index: notes mein aayi files (kitaab ke tabs ki tarah), khule sawaal aur to-dos.
// Khaali hisse batate hain ki kya likhne se woh bharega.
function Index({
  lines,
  fileTo,
  askTo,
  colorOf,
  onAdd,
}: {
  lines: NoteLine[]
  fileTo: (path: string) => string
  askTo: (question: string) => string
  colorOf: ColorOf
  onAdd: (line: string) => void
}) {
  const paths = [...new Set(lines.flatMap((line) => line.parts.flatMap((part) => part.path ?? [])))]
  const questions = [...new Set(lines.filter((line) => line.kind === 'question').map((line) => line.plain))]
  const todos = lines.filter((line) => line.kind === 'todo' || line.kind === 'done')
  const done = todos.filter((line) => line.kind === 'done').length

  return (
    <aside aria-label="In these notes" className="space-y-7 lg:pt-14">
      <IndexPart
        title="Files"
        empty="Type @ to name a file. It gets a tab here."
        filled={paths.length > 0}
        addLabel="Add a file"
        onAdd={() => onAdd('@')}
      >
        <ul className="space-y-1.5">
          {paths.map((path) => (
            <li key={path}>
              <Go
                to={fileTo(path)}
                title={path}
                aria-label={path}
                className="log-tab"
                style={{ '--tint': colorOf(path) } as CSSProperties}
              >
                <PathLabel path={shortFolder(path, 32)} />
              </Go>
            </li>
          ))}
        </ul>
      </IndexPart>
      <IndexPart
        title="Questions"
        empty="End a line with ? to ask it later."
        filled={questions.length > 0}
        addLabel="Add a question"
        onAdd={() => onAdd('?')}
      >
        <ul className="space-y-3 lg:pl-6">
          {questions.map((question) => (
            <li key={question} className="text-sm">
              <p>{question}</p>
              <Go to={askTo(question)} className={`${SMALL_BUTTON} mt-1.5`}>
                <MessageSquareText aria-hidden="true" />
                Ask Gitlas
              </Go>
            </li>
          ))}
        </ul>
      </IndexPart>
      <IndexPart
        title="To-dos"
        empty="Start a line with - [ ] to tick it off later."
        filled={todos.length > 0}
        addLabel="Add a to-do"
        onAdd={() => onAdd(TODO_MARK)}
      >
        <div className="lg:pl-6">
          <div className="flex gap-1" aria-hidden="true">
            {todos.map((_, index) => (
              <span key={index} className={`h-1.5 flex-1 rounded-full ${index < done ? 'bg-ready' : 'bg-line-strong'}`} />
            ))}
          </div>
          <p className="mt-2 text-[13px] text-ink-muted">
            {done} of {todos.length} done
          </p>
        </div>
      </IndexPart>
    </aside>
  )
}

// Index ka ek hissa: title aur "Add" button, neeche list ya (khaali ho toh) use bharne ka tareeka.
function IndexPart({
  title,
  empty,
  filled,
  addLabel,
  onAdd,
  children,
}: {
  title: string
  empty: string
  filled: boolean
  addLabel: string
  onAdd: () => void
  children: ReactNode
}) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-3 lg:pl-6">
        <h2 className="text-[15px]">{title}</h2>
        <button type="button" onClick={onAdd} aria-label={addLabel} className={SMALL_BUTTON}>
          <Plus aria-hidden="true" />
          Add
        </button>
      </div>
      {filled ? children : <p className="text-[13px] text-ink-faint lg:pl-6">{empty}</p>}
    </section>
  )
}
