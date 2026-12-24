/**
 * Time travel: draws a repository as islands, one per main folder, and works out what
 * changed between two stops of the slider.
 *
 * Every file that ever existed gets one fixed spot. An island's oldest files sit in the
 * middle and newer ones around them, so an island grows outwards as time passes and
 * nothing jumps about while the slider moves.
 */
import { OTHER_COLOR, buildAreas } from './areas'
import { buildGraph } from './graph'
import type { GraphFile } from './types'

export type Stop = { label: string; date: string; files: GraphFile[] }

/** `first` is the stop where the file first appeared. */
export type Spot = { path: string; x: number; y: number; first: number }
export type Island = { name: string; color: string; x: number; y: number; radius: number; spots: Spot[] }
export type Chart = {
  islands: Island[]
  left: number
  top: number
  width: number
  height: number
  islandOf: (path: string) => Island | undefined
}

const MAX_ISLANDS = 12
const REST = 'other folders'
const BEACH = 0.9 // land beyond the outermost file
const SMALLEST_CHART = 34 // so three files don't fill the screen
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

// Itni files wale island ka kinaara kitni door hoga. Har file ko barabar jagah milti hai, isliye
// kshetrafal files ke hisaab se badhta hai: chaar guna files matlab chaar guna zameen.
export function coast(files: number): number {
  return files === 0 ? 0 : Math.sqrt(files) + BEACH
}

// Island pe file number `index` ki jagah: beech se bahar ki taraf ghoomta hua spiral, jaise
// surajmukhi ke beej. Isse files barabar failti hain, chahe 3 hon ya 3000.
function spot(index: number): { x: number; y: number } {
  const distance = Math.sqrt(index + 0.5)
  const angle = index * GOLDEN_ANGLE
  return { x: distance * Math.cos(angle), y: distance * Math.sin(angle) }
}

// Islands ko paani mein rakhta hai: sabse bada beech mein, baaki uske chaaron taraf spiral pe
// pehli khaali jagah mein. Spiral chauda hai kyunki screen chaudi hoti hai.
function place(islands: Omit<Island, 'x' | 'y'>[], files: number): Island[] {
  const gap = 2.6 + 0.16 * Math.sqrt(files)
  const room = 0.22 * Math.sqrt(files) // small islands keep space for their name
  const placed: Island[] = []
  for (const island of islands) {
    const size = Math.max(island.radius, room)
    let at = { x: 0, y: 0 }
    for (let turn = 0; ; turn += 0.1) {
      at = { x: turn * 0.6 * Math.cos(turn), y: turn * 0.2 * Math.sin(turn) }
      const free = placed.every(
        (other) => Math.hypot(at.x - other.x, at.y - other.y) > size + Math.max(other.radius, room) + gap,
      )
      if (free) break
    }
    placed.push({ ...island, ...at })
  }
  return placed
}

// Saare stops se ek hi chart banata hai jo slider ke har stop pe chalta hai. Folder aur rang sab
// versions ki files milake tay hote hain, isliye slider hilane pe na jagah badalti hai na rang.
export function chartIslands(stops: Stop[]): Chart {
  const first = new Map<string, number>()
  const files = new Map<string, GraphFile>()
  stops.forEach((stop, index) => {
    for (const file of stop.files) {
      if (!first.has(file.path)) first.set(file.path, index)
      files.set(file.path, file)
    }
  })
  const areas = buildAreas(buildGraph([...files.values()]))
  const biggest = [...areas.list].sort((a, b) => b.files - a.files)
  // One folder too many still gets its own island: "other folders" would hold just that one.
  const kept = new Set(
    biggest.slice(0, biggest.length > MAX_ISLANDS + 1 ? MAX_ISLANDS : MAX_ISLANDS + 1).map((area) => area.name),
  )

  const groups = new Map<string, { color: string; paths: string[] }>()
  for (const path of files.keys()) {
    const area = areas.areaOf(path)
    const name = kept.has(area.name) ? area.name : REST
    const group = groups.get(name) ?? { color: name === REST ? OTHER_COLOR : area.color, paths: [] }
    group.paths.push(path)
    groups.set(name, group)
  }
  const islands = place(
    [...groups]
      .map(([name, { color, paths }]) => ({
        name,
        color,
        radius: coast(paths.length),
        spots: paths
          .sort((a, b) => first.get(a)! - first.get(b)! || a.localeCompare(b))
          .map((path, index) => ({ path, first: first.get(path)!, ...spot(index) })),
      }))
      .sort((a, b) => b.radius - a.radius || a.name.localeCompare(b.name)),
    files.size,
  )

  const edges = {
    left: Math.min(...islands.map((island) => island.x - island.radius)),
    right: Math.max(...islands.map((island) => island.x + island.radius)),
    top: Math.min(...islands.map((island) => island.y - island.radius)),
    bottom: Math.max(...islands.map((island) => island.y + island.radius)),
  }
  const margin = 2 + 0.1 * Math.sqrt(files.size)
  const width = Math.max(SMALLEST_CHART, edges.right - edges.left + margin * 2)
  const height = Math.max(SMALLEST_CHART * 0.45, edges.bottom - edges.top + margin * 2.6)
  const byPath = new Map(islands.flatMap((island) => island.spots.map((item) => [item.path, island])))
  return {
    islands,
    left: (edges.left + edges.right - width) / 2,
    top: (edges.top + edges.bottom - height) / 2 + margin * 0.3, // room for the names below
    width,
    height,
    islandOf: (path) => byPath.get(path),
  }
}

export type Lane = { from: Island; to: Island; imports: number }

// Is stop pe kaunse islands aapas mein jude hain aur kitne imports se. Sirf sabse bhaari raaste
// dikhate hain, warna chart jaala ban jaata.
/** Pairs of islands whose files import each other, busiest first. */
export function lanesAt(chart: Chart, stop: Stop, limit = 20): Lane[] {
  const present = new Set(stop.files.map((file) => file.path))
  const lanes = new Map<string, Lane>()
  for (const file of stop.files) {
    const from = chart.islandOf(file.path)
    for (const target of file.imports) {
      const to = chart.islandOf(target)
      if (!from || !to || from === to || !present.has(target)) continue
      const key = [from.name, to.name].sort().join('\n')
      const lane = lanes.get(key) ?? { from, to, imports: 0 }
      lane.imports += 1
      lanes.set(key, lane)
    }
  }
  return [...lanes.values()].sort((a, b) => b.imports - a.imports).slice(0, limit)
}

export type Changes = {
  added: string[]
  removed: string[]
  moved: { from: string; to: string }[]
}

// Files ko unke naam (path ka aakhri hissa) se jodta hai: "app.py" -> us naam ke saare paths.
function byName(paths: string[]): Map<string, string[]> {
  const names = new Map<string, string[]>()
  for (const path of paths) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    names.set(name, [...(names.get(name) ?? []), path])
  }
  return names
}

// Do stops ke beech kya badla. Ek file gayi aur usi naam ki ek hi nayi aayi toh use "moved" maante
// hain: warna `flask/` ka `src/flask/` banna aisa dikhta jaise sab mita ke dobara likha ho.
export function changesBetween(before: Stop, after: Stop): Changes {
  const old = new Set(before.files.map((file) => file.path))
  const now = new Set(after.files.map((file) => file.path))
  const added = [...now].filter((path) => !old.has(path)).sort()
  const removed = [...old].filter((path) => !now.has(path)).sort()
  const arrived = byName(added)
  const moved: Changes['moved'] = []
  for (const [name, from] of byName(removed)) {
    const to = arrived.get(name) ?? []
    if (from.length === 1 && to.length === 1) moved.push({ from: from[0], to: to[0] })
  }
  const paths = new Set(moved.flatMap((move) => [move.from, move.to]))
  return {
    added: added.filter((path) => !paths.has(path)),
    removed: removed.filter((path) => !paths.has(path)),
    moved,
  }
}

// Kitne imports aisi files ke beech hain jo us stop pe maujood thi. "Code kitna juda hua hai" ka
// seedha number.
export function linkCount(stop: Stop): number {
  const present = new Set(stop.files.map((file) => file.path))
  return stop.files.reduce((sum, file) => sum + file.imports.filter((path) => present.has(path)).length, 0)
}
