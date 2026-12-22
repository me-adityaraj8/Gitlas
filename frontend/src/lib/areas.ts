/**
 * Gives each main folder of a repository its own colour, the way a political map
 * tints countries. The Map and Architecture pages share these, so `hooks` is the
 * same colour on both.
 */
import type { FileGraph } from './graph'

export type Area = { name: string; color: string; files: number }

export type Areas = {
  /** Most code first; folders of tests and examples come after. */
  list: Area[]
  areaOf: (path: string) => Area
}

/** Checked for colour-blind readers in both themes. Any more hues stop being tellable apart. */
const HUES = [1, 2, 3, 4, 5, 6].map((n) => `var(--area-${n})`)
export const OTHER_COLOR = 'var(--area-other)'
export const AREA_COLORS = [...HUES, OTHER_COLOR]

// File ka folder deta hai, utne level tak jitne chahiye: ("a/b/c.js", 1) -> "a". Backend ke
// folder_of jaisa hi hai.
export function folderAt(path: string, depth: number): string {
  const parts = path.split('/').slice(0, -1)
  return parts.length > 0 ? parts.slice(0, depth).join('/') : '(root)'
}

// Lamba folder naam shuru se chhota karta hai: "frontend/src/pages/repo" -> "…/pages/repo". Aakhri
// hissa hi batata hai ki folder kaunsa hai, isliye woh hamesha bachta hai.
export function shortFolder(folder: string, length: number): string {
  let rest = folder
  while (rest.length > length && rest.includes('/')) rest = rest.slice(rest.indexOf('/') + 1)
  return rest === folder ? folder : `…/${rest}`
}

// Agar ek hi folder (jaise src) mein 70% se zyada files hain toh ek level neeche se baantta hai,
// warna poora map ek hi rang ka ho jaata.
function areaDepth(paths: string[]): number {
  const counts = new Map<string, number>()
  for (const path of paths) counts.set(folderAt(path, 1), (counts.get(folderAt(path, 1)) ?? 0) + 1)
  return Math.max(0, ...counts.values()) > 0.7 * paths.length ? 2 : 1
}

// Har main folder ko ek pakka rang deta hai: jin 6 folders mein sabse zyada code hai unhe
// apna rang, baaki sab grey.
// Rang poore repo se tay hota hai, filter se nahi, isliye filter badalne pe rang nahi badalte.
export function buildAreas(graph: FileGraph): Areas {
  const paths = [...graph.files.keys()]
  const depth = areaDepth(paths)
  const counts = new Map<string, number>()
  for (const path of paths) counts.set(folderAt(path, depth), (counts.get(folderAt(path, depth)) ?? 0) + 1)
  // Kisi folder mein asli code ki kitni files hain (tests aur examples chhod ke).
  const code = (name: string) =>
    paths.filter((path) => {
      const role = graph.files.get(path)?.role
      return folderAt(path, depth) === name && role !== 'tests' && role !== 'examples'
    }).length
  const list = [...counts]
    .map(([name, files]) => ({ name, files, code: code(name) }))
    .sort((a, b) => b.code - a.code || b.files - a.files || a.name.localeCompare(b.name))
    .map(({ name, files }, index) => ({ name, files, color: HUES[index] ?? OTHER_COLOR }))
  const byName = new Map(list.map((area) => [area.name, area]))
  return {
    list,
    areaOf: (path) => byName.get(folderAt(path, depth)) ?? { name: '', color: OTHER_COLOR, files: 0 },
  }
}
