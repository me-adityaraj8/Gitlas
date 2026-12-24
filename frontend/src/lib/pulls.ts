/**
 * What a pull request could reach, worked out from the import graph the browser
 * already has: no AI, and nothing from the pull request is run.
 */
import { impactOfAll } from './graph'
import type { FileGraph, Reach } from './graph'
import type { PullFile } from './types'

export type PullCheck = {
  /** The changed files that are on the map, by the name they have there. */
  onMap: string[]
  /** Unchanged files the changes could reach. */
  reached: Reach[]
  /** Tests worth rerunning: the ones it edits and the ones it could reach. */
  tests: string[]
  /** Files it deletes or moves that other files, untouched by it, still import. */
  leftBehind: { path: string; importers: string[] }[]
}

// User ke likhe text se pull request ka number nikaalta hai: "5918", "#5918" ya poora GitHub link.
// Link kisi aur repo ka ho toh saaf bata deta hai, warna galat repo ka PR check ho jaata.
/** Reads a number, "#12" or a GitHub link. Gives a message to show when it can't. */
export function parsePull(text: string, fullName: string): { number: number } | { problem: string } {
  const value = text.trim()
  const link = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d{1,7})(?:[/?#].*)?$/i.exec(value)
  if (link && link[1].toLowerCase() !== fullName.toLowerCase()) {
    return { problem: `That pull request belongs to ${link[1]}. This page checks ${fullName}.` }
  }
  const number = Number(link?.[2] ?? /^#?(\d{1,7})$/.exec(value)?.[1] ?? 0)
  if (number > 0) return { number }
  return { problem: `Paste a link like github.com/${fullName}/pull/12, or just its number.` }
}

// File ka woh naam deta hai jo map pe hai. Rename hui file map pe purane naam se ho sakti hai,
// kyunki map indexed commit ka hai.
/** The changed file's name on the map, or null when the map doesn't have it. */
export function nameOnMap(graph: FileGraph, file: PullFile): string | null {
  return [file.path, file.previous_path].find((path) => path && graph.files.has(path)) ?? null
}

// Chalane layak tests chunta hai. Tests folder mein conftest.py jaise helpers bhi hote hain, isliye
// unhe chhod ke "test" ya "spec" naam wali files lete hain; aisa koi naam na ho (Express jaise
// repos mein) toh baaki sab.
/** The tests among `paths` that can be run, leaving helpers such as conftest.py out. */
export function testsAmong(graph: FileGraph, paths: string[]): string[] {
  const tests = paths.filter(
    (path) => graph.files.get(path)?.role === 'tests' && !/(^|\/)(conftest|__init__)\.py$/.test(path),
  )
  const named = tests.filter((path) => /(^|[._-])(test|spec)s?[._-]/i.test(path.split('/').pop() ?? ''))
  return named.length > 0 ? named : tests
}

// Pull request ka poora hisaab: kaunsi badli files map pe hain, unse kahan tak asar ja sakta hai,
// kaunse tests dobara chalane chahiye, aur kaunsi hatayi hui file abhi bhi kahin import ho rahi hai.
export function checkPull(graph: FileGraph, files: PullFile[]): PullCheck {
  const changed = files.flatMap((file) => {
    const path = nameOnMap(graph, file)
    return path ? [{ path, gone: file.status === 'removed' || path !== file.path }] : []
  })
  const onMap = changed.map((file) => file.path)
  const touched = new Set(onMap)
  const reached = impactOfAll(graph, onMap)
  const removed = new Set(files.filter((file) => file.status === 'removed').map((file) => file.path))
  return {
    onMap,
    reached,
    tests: testsAmong(
      graph,
      [...onMap, ...reached.map((item) => item.path)].filter((path) => !removed.has(path)),
    ),
    leftBehind: changed
      .filter((file) => file.gone)
      .map((file) => ({
        path: file.path,
        importers: (graph.importedBy.get(file.path) ?? []).filter((path) => !touched.has(path)),
      }))
      .filter((file) => file.importers.length > 0),
  }
}
