/**
 * Private notes about a repository, kept as a logbook page. You write plain text;
 * the page reads it as you type. Files are marked in their folder's colour from the
 * Map, questions and to-dos get a mark in the margin, and all three are gathered
 * beside the page.
 */
import { AtSign, Check, Heading, ListTodo, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router'

import { PageHeader, PathLabel } from '../../components/ui'
import { OTHER_COLOR, buildAreas, shortFolder } from '../../lib/areas'
import { buildGraph } from '../../lib/graph'
import { rankPaths } from '../../lib/match'
import { fileFinder, mentionBefore, readNotes, starterLines, toggleMark, toggleTodo } from '../../lib/notes'
import type { NoteLine, NotePart } from '../../lib/notes'
import { useFiles, useGraph, useSaveNotes, useSuggestions } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink, repoPath } from '../../lib/repoPages'
import type { RepositoryDetail } from '../../lib/types'

const MAX_LENGTH = 20_000
const SAVE_AFTER_MS = 900
const TODO_MARK = '- [ ] '

type ColorOf = (path: string) => string

// Notes page. key={repo.id} isliye ki doosre repo pe jaate hi page naya bane, warna ek repo ke notes
// doosre mein save ho sakte the.
export function Notes() {
  const repo = useRepo()
  return <Logbook key={repo.id} repo={repo} />
}

// Notes ko apne aap save karta hai: likhna rukne ke thodi der baad, aur page chhodte waqt bhi.
// `draft` sirf tab hota hai jab kuch save hona baaki ho; warna server wala text dikhta hai, isliye
// purana text kabhi naye ke upar save nahi hota.
function useAutosave(repo: RepositoryDetail) {
  const save = useSaveNotes(repo.id)
  const { mutate, reset, isPending, isError } = save
  const [draft, setDraft] = useState<string | null>(null)
  const unsaved = useRef<string | null>(null)

  // Abhi ka text save karta hai. Is beech kuch aur likha gaya ho toh draft bana rehta hai aur phir
  // se save hota hai.
  function saveNow() {
    if (draft === null || isPending) return
    mutate(draft, { onSuccess: () => setDraft((now) => (now === draft ? null : now)) })
  }

  // Naya text rakhta hai. Pichhla save fail hua tha toh woh error hata deta hai, taaki phir koshish
  // ho.
  function write(text: string) {
    if (isError) reset()
    setDraft(text)
  }

  useEffect(() => {
    unsaved.current = draft
    if (draft === null) return
    const timer = isPending || isError ? undefined : setTimeout(saveNow, SAVE_AFTER_MS)
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('beforeunload', warn)
    }
  })

  // Leaving for another page of the app: save what the timer hasn't yet.
  useEffect(
    () => () => {
      if (unsaved.current !== null) mutate(unsaved.current)
    },
    [mutate],
  )

  let status = 'Saves as you write'
  if (isError) status = 'Not saved'
  else if (draft !== null) status = 'Saving'
  else if (save.isSuccess) status = 'Saved'
  return { text: draft ?? repo.notes, write, saveNow, status, failed: isError }
}

// Poora logbook: upar tools, beech mein likhne ka page, side mein uska index. Text ek hi textarea
// mein hai; uske peeche wahi lines rang ke saath dikhti hain (dekho Line).
function Logbook({ repo }: { repo: RepositoryDetail }) {
  const { text, write, saveNow, status, failed } = useAutosave(repo)
  const files = useFiles(repo.id)
  const graph = useGraph(repo.id, repo.commit_sha)
  const suggestions = useSuggestions(repo.id)
  const input = useRef<HTMLTextAreaElement>(null)
  const [caret, setCaret] = useState<number | null>(null)
  const [choice, setChoice] = useState(0)
  const [menuClosed, setMenuClosed] = useState(false)

  const findFile = useMemo(() => fileFinder((files.data ?? []).map((file) => file.path)), [files.data])
  const lines = useMemo(() => readNotes(text, findFile), [text, findFile])
  const graphFiles = graph.data?.files
  const areas = useMemo(() => (graphFiles ? buildAreas(buildGraph(graphFiles)) : null), [graphFiles])
  // File ke folder ka rang deta hai, wahi jo Map pe hai. Graph aane tak sab grey.
  const colorOf: ColorOf = (path) => areas?.areaOf(path).color ?? OTHER_COLOR

  const current = caret === null ? -1 : text.slice(0, caret).split('\n').length - 1
  const mention = caret === null || menuClosed ? null : mentionBefore(text, caret)
  const allFiles = files.data ?? []
  const found = mention === null ? [] : mention ? rankPaths(allFiles, mention) : allFiles
  const matches = found.slice(0, 6).map((file) => file.path)
  const chosen = Math.min(choice, matches.length - 1)

  // Starters stay in pencil until something of the reader's own is on the page.
  const starters = starterLines(repo.insights, suggestions.data ?? [])
  const written = text.split('\n').filter((line) => line.trim())
  const pencilled = written.every((line) => starters.includes(line))
    ? starters.filter((line) => !written.includes(line))
    : []

  // Code se text badalta hai (button, menu, Enter) aur cursor sahi jagah rakhta hai. flushSync
  // isliye ki cursor tabhi rakha ja sakta hai jab naya text textarea mein aa chuka ho.
  function edit(next: string, position: number) {
    if (next.length > MAX_LENGTH) return
    flushSync(() => {
      write(next)
      setCaret(position)
      setChoice(0)
    })
    input.current?.focus()
    input.current?.setSelectionRange(position, position)
  }

  // Cursor wali line ko badalta hai, jaise heading ya to-do banana.
  function changeLine(change: (line: string) => string) {
    const at = input.current?.selectionStart ?? text.length
    const start = text.lastIndexOf('\n', at - 1) + 1
    const end = text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at)
    const line = change(text.slice(start, end))
    edit(text.slice(0, start) + line + text.slice(end), start + line.length)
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
  // pe Enter dabane se agla to-do (khaali to-do pe Enter list khatam karta hai).
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      saveNow()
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
      if (at !== selectionEnd || !/^- \[[ xX]\] /.test(line)) return
      event.preventDefault()
      if (line.length === TODO_MARK.length) edit(text.slice(0, at - line.length) + text.slice(at), at - line.length)
      else edit(`${text.slice(0, at)}\n${TODO_MARK}${text.slice(at)}`, at + 1 + TODO_MARK.length)
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader title="Notes">Only you can see these.</PageHeader>
      <div className="mt-6 grid gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="log-sheet">
          <div className="flex flex-wrap items-center gap-x-1 border-b border-line-strong px-3 py-2">
            <Tool icon={<Heading />} label="Heading" onClick={() => changeLine((line) => toggleMark(line, '# '))} />
            <Tool icon={<ListTodo />} label="To-do" onClick={() => changeLine((line) => toggleMark(line, TODO_MARK))} />
            <Tool icon={<AtSign />} label="File" onClick={startMention} />
            <span className={`ml-auto px-2 text-[13px] ${failed ? 'text-failed' : 'text-ink-faint'}`} role="status">
              {status}
            </span>
            {failed && (
              <button type="button" onClick={saveNow} className="pr-2 text-[13px] underline">
                Try again
              </button>
            )}
          </div>
          <div className="log-paper flex flex-1 flex-col">
            <div className={`relative ${pencilled.length > 0 ? '' : 'flex-1'}`}>
              {lines.map((line, index) => (
                <Line
                  key={index}
                  line={line}
                  repoId={repo.id}
                  colorOf={colorOf}
                  onToggle={() => write(toggleTodo(text, index))}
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
                  write(event.target.value)
                  setCaret(event.target.selectionStart)
                  setChoice(0)
                  setMenuClosed(false)
                }}
                onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
                onBlur={() => setCaret(null)}
                onKeyDown={onKeyDown}
                maxLength={MAX_LENGTH}
                aria-label={`Notes about ${repo.full_name}`}
                aria-controls={matches.length > 0 ? 'note-files' : undefined}
                aria-activedescendant={matches.length > 0 ? `note-file-${chosen}` : undefined}
                placeholder={`What have you learned about ${repo.name}?`}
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
        <Index lines={lines} repoId={repo.id} colorOf={colorOf} />
      </div>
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
  repoId,
  colorOf,
  onToggle,
  children,
}: {
  line: NoteLine
  repoId: number
  colorOf: ColorOf
  onToggle: () => void
  children?: ReactNode
}) {
  const isTodo = line.kind === 'todo' || line.kind === 'done'
  return (
    <div className={`log-text log-line log-${line.kind}`}>
      {line.kind === 'question' && (
        <Link to={askLink(repoId, line.plain)} className="log-mark log-mark-ask" title="Ask Gitlas this" tabIndex={-1}>
          ?
        </Link>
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

// Ask page ka link jisme sawaal pehle se likha ho. Bhejta user khud hai.
function askLink(repoId: number, question: string): string {
  return `${repoPath(repoId, 'ask')}?q=${encodeURIComponent(question)}`
}

// Page ke side ka index: notes mein aayi files (kitaab ke tabs ki tarah), khule sawaal aur to-dos.
// Khaali hisse batate hain ki kya likhne se woh bharega.
function Index({ lines, repoId, colorOf }: { lines: NoteLine[]; repoId: number; colorOf: ColorOf }) {
  const paths = [...new Set(lines.flatMap((line) => line.parts.flatMap((part) => part.path ?? [])))]
  const questions = [...new Set(lines.filter((line) => line.kind === 'question').map((line) => line.plain))]
  const todos = lines.filter((line) => line.kind === 'todo' || line.kind === 'done')
  const done = todos.filter((line) => line.kind === 'done').length

  return (
    <aside aria-label="In these notes" className="space-y-7 lg:pt-14">
      <IndexPart title="Files" empty="Type @ to name a file. It gets a tab here." filled={paths.length > 0}>
        <ul className="space-y-1.5">
          {paths.map((path) => (
            <li key={path}>
              <Link
                to={fileLink(repoId, path)}
                title={path}
                aria-label={path}
                className="log-tab"
                style={{ '--tint': colorOf(path) } as CSSProperties}
              >
                <PathLabel path={shortFolder(path, 32)} />
              </Link>
            </li>
          ))}
        </ul>
      </IndexPart>
      <IndexPart title="Questions" empty="End a line with ? to ask it later." filled={questions.length > 0}>
        <ul className="space-y-3 lg:pl-6">
          {questions.map((question) => (
            <li key={question} className="text-sm">
              <p>{question}</p>
              <Link to={askLink(repoId, question)} className="text-[13px] text-water underline underline-offset-2">
                Ask Gitlas
              </Link>
            </li>
          ))}
        </ul>
      </IndexPart>
      <IndexPart title="To-dos" empty="Start a line with - [ ] to tick it off later." filled={todos.length > 0}>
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

// Index ka ek hissa: title, aur uske neeche list ya (khaali ho toh) use bharne ka tareeka.
function IndexPart({
  title,
  empty,
  filled,
  children,
}: {
  title: string
  empty: string
  filled: boolean
  children: ReactNode
}) {
  return (
    <section>
      <h2 className="mb-2 text-[15px] lg:pl-6">{title}</h2>
      {filled ? children : <p className="text-[13px] text-ink-faint lg:pl-6">{empty}</p>}
    </section>
  )
}
