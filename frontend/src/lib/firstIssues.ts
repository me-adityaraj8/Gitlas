/**
 * Ranks beginner issues from safest to riskiest by how much other code depends on the
 * files each one is probably about. Worked out from the import graph, with no AI.
 */
import { impactOf, impactOfAll } from './graph'
import type { FileGraph } from './graph'
import { testsAmong } from './pulls'
import type { FirstIssue } from './types'

export type Depth = 'shallow' | 'open' | 'deep'

export type RankedIssue = FirstIssue & {
  /** Files a change could reach, or null when its files are unknown or not on the map. */
  reach: number | null
  tests: number
  depth: Depth | null
}

// Kitni files tak asar jaata hai, usse "paani kitna gehra hai" tay karta hai. Hissa repo ke size se
// dekhte hain: 40 files chhote repo mein bahut hain, bade mein kuch nahi. Chhote repo ke liye 3 aur
// 10 ki kam se kam seema hai.
export function depthOf(reach: number, files: number): Depth {
  if (reach <= Math.max(3, files * 0.05)) return 'shallow'
  return reach <= Math.max(10, files * 0.25) ? 'open' : 'deep'
}

// Issues ko sabse aasan (jinki files pe kam code tika hai) se sabse gehre tak lagata hai. Jinki file
// ka andaaza nahi laga woh aakhir mein: unhe "safe" kehna galat hoga.
export function rankIssues(graph: FileGraph, issues: FirstIssue[]): RankedIssue[] {
  return issues
    .map((issue): RankedIssue => {
      const onMap = issue.files.map((file) => file.path).filter((path) => graph.files.has(path))
      if (onMap.length === 0) return { ...issue, reach: null, tests: 0, depth: null }
      const reached = impactOfAll(graph, onMap).map((item) => item.path)
      return {
        ...issue,
        reach: reached.length,
        tests: testsAmong(graph, reached).length,
        depth: depthOf(reached.length, graph.files.size),
      }
    })
    .sort((a, b) => (a.reach ?? Infinity) - (b.reach ?? Infinity) || b.tests - a.tests || a.number - b.number)
}

export type SafeStart = { path: string; reach: number; tests: number }

// Beginner issue na mile tab bhi kuch kaam ka dikhane ke liye: aisi files jinhe koi test seedha
// import karta hai aur jinpe kam code tika hai. Galti hui toh test pakad lega aur asar door tak
// nahi jaayega.
/** Files a newcomer could safely change: a test imports them, and little else depends on them. */
export function safeStarts(graph: FileGraph, limit = 6): SafeStart[] {
  return [...graph.files.values()]
    .filter((file) => file.role !== 'tests' && file.role !== 'examples')
    .map((file) => ({
      path: file.path,
      reach: impactOf(graph, file.path).length,
      tests: testsAmong(graph, graph.importedBy.get(file.path) ?? []).length,
    }))
    .filter((file) => file.tests > 0 && depthOf(file.reach, graph.files.size) !== 'deep')
    .sort((a, b) => a.reach - b.reach || b.tests - a.tests || a.path.localeCompare(b.path))
    .slice(0, limit)
}
