/**
 * Reads plain-text notes line by line: which lines are headings, to-dos or
 * questions, and which words are files of the repository. The notes stay one
 * piece of text; everything the Notes page shows around it comes from here.
 */
import type { Insights } from './types'

export const MAX_LENGTH = 20_000

export type NotePart = { text: string; path?: string }
export type NoteLine = {
  kind: 'text' | 'heading' | 'todo' | 'done' | 'question'
  /** What the line starts with: "- [ ] ", "# ", or nothing. */
  mark: string
  /** The rest of the line, cut at the file names. */
  parts: NotePart[]
  /** The same as plain text, as it's shown beside the notes. */
  plain: string
}

const TODO = /^(\s*[-*] \[)([ xX])(\] ?)/
const MARKS = /^\s*(?:[-*] \[[ xX]\]|[-*>]|#{1,6}|\d+\.)\s+/
const FILE_LIKE = /[\w.][\w@./[\]()+-]*\w/g

// Files ka lookup banata hai: poora path ("src/app.py") ya sirf naam ("app.py"), agar us naam ki ek
// hi file ho. Do files ka naam same ho toh andaaza nahi lagate.
export function fileFinder(paths: string[]): (word: string) => string | undefined {
  const known = new Set(paths)
  const byName = new Map<string, string | undefined>()
  for (const path of paths) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    if (name.includes('.')) byName.set(name, byName.has(name) ? undefined : path)
  }
  return (word) => (known.has(word) ? word : byName.get(word))
}

// Text ko tukdon mein todta hai, taaki file ke naam alag rang mein dikh sakein. Saare tukde jodo
// toh wahi text wapas milta hai.
function splitFiles(line: string, findFile: (word: string) => string | undefined): NotePart[] {
  const parts: NotePart[] = []
  let end = 0
  for (const match of line.matchAll(FILE_LIKE)) {
    const path = findFile(match[0])
    if (!path) continue
    if (match.index > end) parts.push({ text: line.slice(end, match.index) })
    parts.push({ text: match[0], path })
    end = match.index + match[0].length
  }
  if (end < line.length) parts.push({ text: line.slice(end) })
  return parts
}

// Poore notes ko lines mein padhta hai aur har line ka kind batata hai. "?" pe khatam hone wali line
// sawaal hai, "- [ ]" to-do, "#" heading.
export function readNotes(
  text: string,
  findFile: (word: string) => string | undefined,
): NoteLine[] {
  return text.split('\n').map((line) => {
    const box = TODO.exec(line)
    let kind: NoteLine['kind'] = 'text'
    if (box) kind = box[2] === ' ' ? 'todo' : 'done'
    else if (/^#{1,6} /.test(line)) kind = 'heading'
    else if (/\w.*\?\s*$/.test(line)) kind = 'question'
    const mark = MARKS.exec(line)?.[0] ?? ''
    const words = line.slice(mark.length)
    return { kind, mark, parts: splitFiles(words, findFile), plain: words.trim() }
  })
}

// To-do line ka tick lagata ya hatata hai: "- [ ] x" <-> "- [x] x".
export function toggleTodo(text: string, index: number): string {
  const lines = text.split('\n')
  lines[index] = lines[index].replace(TODO, (_, open, mark, close) => {
    return `${open}${mark === ' ' ? 'x' : ' '}${close}`
  })
  return lines.join('\n')
}

// Line ke shuru mein nishaan ("- [ ] " ya "# ") lagata hai, aur pehle se ho toh hata deta hai.
export function toggleMark(line: string, mark: string): string {
  return line.startsWith(mark) ? line.slice(mark.length) : mark + line.replace(MARKS, '')
}

// Line ko sawaal banata hai ("?" lagake), ya pehle se ho toh "?" hata deta hai.
export function toggleQuestion(line: string): string {
  return line.endsWith('?') ? line.slice(0, -1) : `${line.trimEnd()}?`
}

// Cursor ke theek pehle "@kuch" likha ho toh woh "kuch" deta hai, warna null. File chunne ka menu
// isi se khulta hai.
export function mentionBefore(text: string, caret: number): string | null {
  return /(?:^|[\s(])@([\w./-]*)$/.exec(text.slice(0, caret))?.[1] ?? null
}

// Khaali page ke liye shuruaati lines, is repo ke apne data se: kaunsi files pehle padhni hain, aur
// woh sawaal jo Ask page bhi suggest karta hai.
export function starterLines(insights: Insights | null, questions: string[]): string[] {
  const reading = (insights?.entry_points ?? [])
    .filter((entry) => /^(creates|runs) /.test(entry.reason) && !/\.(md|rst)$/i.test(entry.path))
    .slice(0, 2)
    .map((entry) => `- [ ] Read ${entry.path}, which ${entry.reason}`)
  return [...reading, ...questions.slice(0, 3)]
}
