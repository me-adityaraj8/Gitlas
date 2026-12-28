/**
 * The import graph for the Map page, worked out in the browser from one
 * /graph response: what a file imports, what imports it, and which files a
 * change could reach (directly, or further down the chain).
 */
import type { FileRole, GraphFile } from './types'

/** Languages whose imports are read, as in the backend's code_graph.py. */
export const MAPPED_LANGUAGES = ['python', 'javascript', 'typescript', 'java', 'c', 'cpp']
export const MAPPED_LABEL = 'Python, JavaScript, TypeScript, Java, C and C++'

/**
 * A file reached by following imports, `depth` steps away; `via` is the step before it,
 * or null when that can only be the one file the walk started from.
 */
export type Reach = { path: string; depth: number; via: string | null }

export type FileGraph = {
  files: Map<string, GraphFile>
  importedBy: Map<string, string[]>
}

/** Explorer groups, in the order the Map page shows them. */
export const ROLES: { id: FileRole; label: string }[] = [
  { id: 'routes', label: 'Routes and pages' },
  { id: 'components', label: 'Components' },
  { id: 'library', label: 'Libraries' },
  { id: 'config', label: 'Config' },
  { id: 'tests', label: 'Tests' },
  { id: 'examples', label: 'Examples' },
]

// API ki files ki list se do lookups banata hai: path se file, aur ulta rishta (kaun is file ko
// import karta hai). Backend sirf "yeh kise import karti hai" bhejta hai; "imported by" yahin banta
// hai, ek baar, taaki har click turant ho.
export function buildGraph(files: GraphFile[]): FileGraph {
  const byPath = new Map(files.map((file) => [file.path, file]))
  const importedBy = new Map<string, string[]>()
  for (const file of files) {
    for (const target of file.imports) {
      if (!byPath.has(target)) continue
      const list = importedBy.get(target) ?? []
      list.push(file.path)
      importedBy.set(target, list)
    }
  }
  for (const list of importedBy.values()) list.sort()
  return { files: byPath, importedBy }
}

// Graph pe breadth-first search: `starts` se `next` ke rishte follow karke har file kitne kadam
// door hai aur kis file ke raaste pahunchi, yeh deta hai. Impact (ulti disha) aur dependencies
// (seedhi disha) dono isi se bante hain. Ek se zyada starts hon (pull request) toh sab ek saath
// chalte hain, isliye har file apne sabse paas wale start se gini jaati hai.
function walk(starts: string[], next: (path: string) => string[]): Reach[] {
  const seen = new Set(starts)
  const found: Reach[] = []
  let layer = starts
  for (let depth = 1; layer.length > 0; depth++) {
    const nextLayer: string[] = []
    for (const from of layer) {
      for (const path of next(from)) {
        if (seen.has(path)) continue
        seen.add(path)
        found.push({ path, depth, via: depth === 1 && starts.length === 1 ? null : from })
        nextLayer.push(path)
      }
    }
    layer = nextLayer
  }
  return found.sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path))
}

// "Is file ko badla toh kya asar ho sakta hai?": jo files ise seedha import karti hain (direct) aur
// jo unke zariye isse judi hain (indirect). Storm ka "change rehearsal" yahi hai.
/** Files that import `path`, directly (depth 1) or through other files. */
export function impactOf(graph: FileGraph, path: string): Reach[] {
  return impactOfAll(graph, [path])
}

// Kai files ek saath badlein (jaise ek pull request) toh kahan tak asar ho sakta hai. Jo files khud
// badli hain woh nateeje mein nahi aati.
/** Files that import any of `paths`, directly or through other files, leaving out `paths`. */
export function impactOfAll(graph: FileGraph, paths: string[]): Reach[] {
  return walk(paths, (from) => graph.importedBy.get(from) ?? [])
}

// Is file ko chalne ke liye kaunsi files chahiye: jo yeh import karti hai, aur jo woh files aage
// import karti hain.
/** Files `path` imports, directly or further down the chain. */
export function dependenciesOf(graph: FileGraph, path: string): Reach[] {
  return walk([path], (from) => graph.files.get(from)?.imports.filter((p) => graph.files.has(p)) ?? [])
}

// Sabse zyada import hone wali files: Map page pe "yahan se shuru karo" ke liye, kyunki inhe
// badalne ka asar sabse zyada hota hai.
export function mostImported(graph: FileGraph, limit = 6): { path: string; count: number }[] {
  return [...graph.importedBy.entries()]
    .map(([path, list]) => ({ path, count: list.length }))
    .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path))
    .slice(0, limit)
}
