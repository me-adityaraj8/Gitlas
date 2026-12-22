/**
 * Works out the architecture diagram, with no React in it. Folders (or files, in a
 * small repository) become blocks, and imports become arrows that run down the page:
 *  1. group: files into blocks, in as much detail as fits one diagram;
 *  2. rank: a block sits above the ones it imports;
 *  3. arrange: order each row so arrows cross less, and give long arrows their own
 *     lane between blocks so they never run behind one;
 *  4. draw: one curve per pair of blocks, thicker for more imports.
 */
import { folderAt } from './areas'
import type { FileGraph } from './graph'

type Point = { x: number; y: number }

export type Block = {
  /** A folder, or a file's path. */
  name: string
  files: number
  /** A folder's files that other folders import most, as [path, number of outside importers]. */
  keyFiles: [path: string, users: number][]
  /** Nothing else here imports it. */
  isEntry: boolean
  x: number
  y: number
  height: number
}

/** `back` marks an import that runs up the page, against the main direction. */
export type Flow = {
  from: string
  to: string
  imports: number
  d: string
  width: number
  back: boolean
  label: Point
}

export type Diagram = {
  unit: 'folder' | 'file'
  blocks: Block[]
  flows: Flow[]
  width: number
  height: number
  /** What shares no imports with anything else here, largest first. */
  islands: { name: string; files: number }[]
}

export const BLOCK_WIDTH = 184
export const BLOCK_HEAD = 52
export const KEY_FILE_ROW = 26

const BLOCK_PADDING = 6
const MAX_BLOCKS = 12
const PER_ROW = 3 // fits a laptop window beside the side rail
const GAP = 22
const LANE = 18 // the width a long arrow gets when it passes a row of blocks
const ROW_GAP = 84
const KEY_FILES = 3

type Pair = { from: string; to: string; imports: number }

/** Which block a file belongs to: a folder, or the file itself. */
type Grouping = (path: string) => string

// Blocks ke beech ke imports ginta hai: "hooks -> lib, 5 imports". Ek hi block ke andar wale nahi.
function pairsIn(graph: FileGraph, paths: string[], groupOf: Grouping): Pair[] {
  const shown = new Set(paths)
  const pairs = new Map<string, Pair>()
  for (const path of paths) {
    for (const target of graph.files.get(path)?.imports ?? []) {
      const from = groupOf(path)
      const to = groupOf(target)
      if (!shown.has(target) || from === to) continue
      const pair = pairs.get(`${from}>${to}`) ?? { from, to, imports: 0 }
      pair.imports += 1
      pairs.set(`${from}>${to}`, pair)
    }
  }
  return [...pairs.values()]
}

// Pairs mein aane wale saare alag blocks.
function namesIn(pairs: Pair[]): string[] {
  return [...new Set(pairs.flatMap((pair) => [pair.from, pair.to]))].sort()
}

// Kitni detail dikhani hai: top folders, unke andar ke folders, ya seedha files. Sabse zyada detail
// wala chunta hai jo 12 blocks mein aa jaaye. Express jaisi chhoti library mein files hi dikhti hain,
// kyunki uska saara code ek folder mein hai.
function pickGrouping(graph: FileGraph, paths: string[]): { unit: 'folder' | 'file'; groupOf: Grouping } {
  const options = [
    ...[1, 2, 3, 4, 5].map((depth) => ({
      unit: 'folder' as const,
      groupOf: (path: string) => folderAt(path, depth),
    })),
    { unit: 'file' as const, groupOf: (path: string) => path },
  ]
  let best = options[0]
  let most = namesIn(pairsIn(graph, paths, best.groupOf)).length
  for (const option of options.slice(1)) {
    const count = namesIn(pairsIn(graph, paths, option.groupOf)).length
    if (count > most && count <= MAX_BLOCKS) {
      best = option
      most = count
    }
  }
  return best
}

// Folders ko upar se neeche ki line mein lagata hai: importer pehle, jo import hota hai woh baad mein.
// Do folders ek doosre ko import karein (cycle) toh jo zyada import karta hai woh upar jaata hai.
function topToBottom(folders: string[], pairs: Pair[]): string[] {
  const left = new Set(folders)
  const order: string[] = []
  while (left.size > 0) {
    const inside = pairs.filter((pair) => left.has(pair.from) && left.has(pair.to))
    // Is folder se kitne imports nikalte hain, minus kitne aate hain. Koi na aata ho toh sabse pehle.
    const score = (folder: string) => {
      const incoming = inside.filter((pair) => pair.to === folder).reduce((sum, p) => sum + p.imports, 0)
      const outgoing = inside.filter((pair) => pair.from === folder).reduce((sum, p) => sum + p.imports, 0)
      return incoming === 0 ? Infinity : outgoing - incoming
    }
    const next = [...left].reduce((best, folder) => (score(folder) > score(best) ? folder : best))
    order.push(next)
    left.delete(next)
  }
  return order
}

// Har folder ki row: apne har importer se kam se kam ek neeche. Jise koi import nahi karta woh apne
// sabse paas wale target ke theek upar aata hai, taaki arrows chhote rahein. Bahut chaudi row ko do
// mein tod dete hain.
function rowsOf(order: string[], pairs: Pair[]): string[][] {
  const place = new Map(order.map((folder, index) => [folder, index]))
  const down = pairs.filter((pair) => place.get(pair.from)! < place.get(pair.to)!)
  const rank = new Map(order.map((folder) => [folder, 0]))
  for (const folder of order) {
    for (const pair of down.filter((item) => item.from === folder)) {
      rank.set(pair.to, Math.max(rank.get(pair.to)!, rank.get(folder)! + 1))
    }
  }
  for (const folder of order) {
    const targets = down.filter((pair) => pair.from === folder).map((pair) => rank.get(pair.to)!)
    if (targets.length > 0 && !down.some((pair) => pair.to === folder)) {
      rank.set(folder, Math.min(...targets) - 1)
    }
  }
  const rows: string[][] = []
  for (let level = 0; level <= Math.max(0, ...rank.values()); level++) {
    const row = order.filter((folder) => rank.get(folder) === level)
    for (let start = 0; start < row.length; start += PER_ROW) rows.push(row.slice(start, start + PER_ROW))
  }
  return rows
}

// Row mein ek jagah: ya toh folder ka block, ya kisi lambe arrow ke guzarne ki patli lane.
type Slot = { id: string; width: number; x: number }

const middle = (slot: Slot) => slot.x + slot.width / 2

// Ek row ke slots ko left se right rakhta hai, poori row diagram ke beech mein.
function spreadRow(row: Slot[], total: number) {
  const width = row.reduce((sum, slot) => sum + slot.width + GAP, -GAP)
  let x = (total - width) / 2
  for (const slot of row) {
    slot.x = x
    x += slot.width + GAP
  }
}

// Upar-neeche ke points se guzarti smooth line: har point pe seedhi khadi, beech mein mudti hui.
function smooth(points: Point[]): string {
  return points
    .map((point, index) => {
      if (index === 0) return `M${point.x} ${point.y}`
      const before = points[index - 1]
      const bend = (point.y - before.y) / 2
      return `C${before.x} ${before.y + bend} ${point.x} ${point.y - bend} ${point.x} ${point.y}`
    })
    .join(' ')
}

// Poora diagram banata hai: files se blocks, imports se arrows, aur sabki jagah. `skip` se tests aur
// examples jaisi files hata sakte hain. Component sirf isi ka result draw karta hai.
export function layoutArchitecture(graph: FileGraph, skip: (path: string) => boolean): Diagram {
  const paths = [...graph.files.keys()].filter((path) => !skip(path))
  const { unit, groupOf } = pickGrouping(graph, paths)
  let pairs = pairsIn(graph, paths, groupOf)

  // Top level pe hi 12 se zyada folders hon toh sabse zyada jude hue rakhte hain.
  const weight = (folder: string) =>
    pairs.reduce((sum, pair) => sum + (pair.from === folder || pair.to === folder ? pair.imports : 0), 0)
  const kept = new Set(
    namesIn(pairs)
      .sort((a, b) => weight(b) - weight(a) || a.localeCompare(b))
      .slice(0, MAX_BLOCKS),
  )
  pairs = pairs.filter((pair) => kept.has(pair.from) && kept.has(pair.to))
  const names = namesIn(pairs)
  const filesIn = (name: string) => paths.filter((path) => groupOf(path) === name)

  const rows = rowsOf(topToBottom(names, pairs), pairs)
  const rowOf = new Map(rows.flatMap((row, index) => row.map((folder) => [folder, index] as const)))

  // Slots: every block, plus a lane in each row that a long arrow passes.
  const slots: Slot[][] = rows.map((row) => row.map((id) => ({ id, width: BLOCK_WIDTH, x: 0 })))
  const routes = pairs.map((pair) => {
    const back = rowOf.get(pair.from)! > rowOf.get(pair.to)!
    const [upper, lower] = back ? [pair.to, pair.from] : [pair.from, pair.to]
    const chain = [slots[rowOf.get(upper)!].find((slot) => slot.id === upper)!]
    for (let row = rowOf.get(upper)! + 1; row < rowOf.get(lower)!; row++) {
      const lane = { id: `${pair.from}>${pair.to}@${row}`, width: LANE, x: 0 }
      slots[row].push(lane)
      chain.push(lane)
    }
    chain.push(slots[rowOf.get(lower)!].find((slot) => slot.id === lower)!)
    return { ...pair, back, chain }
  })

  const total = Math.max(0, ...slots.map((row) => row.reduce((sum, slot) => sum + slot.width + GAP, -GAP)))
  for (const row of slots) spreadRow(row, total)

  // Pull each slot towards the slots it connects to, a few times over, so fewer arrows cross.
  const joined = new Map<Slot, Slot[]>()
  for (const { chain } of routes) {
    chain.forEach((slot, index) => {
      const next = [chain[index - 1], chain[index + 1]].filter((item) => item !== undefined)
      joined.set(slot, [...(joined.get(slot) ?? []), ...next])
    })
  }
  for (let round = 0; round < 8; round++) {
    for (const row of slots) {
      const pull = new Map(
        row.map((slot) => {
          const others = joined.get(slot) ?? []
          return [slot, others.reduce((sum, other) => sum + middle(other), 0) / Math.max(1, others.length)]
        }),
      )
      row.sort((a, b) => pull.get(a)! - pull.get(b)!)
      spreadRow(row, total)
    }
  }

  // Blocks, row by row.
  const blocks = new Map<string, Block>()
  const tops: number[] = []
  const heights: number[] = []
  let y = 0
  rows.forEach((row, index) => {
    for (const folder of row) {
      const files = filesIn(folder)
      const keyFiles = (unit === 'folder' ? files : [])
        .map((path): [string, number] => [
          path,
          (graph.importedBy.get(path) ?? []).filter((user) => !skip(user) && groupOf(user) !== folder).length,
        ])
        .filter(([, users]) => users > 0)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, KEY_FILES)
      blocks.set(folder, {
        name: folder,
        files: files.length,
        keyFiles,
        isEntry: !pairs.some((pair) => pair.to === folder),
        x: slots[index].find((slot) => slot.id === folder)!.x,
        y,
        height: BLOCK_HEAD + (keyFiles.length > 0 ? keyFiles.length * KEY_FILE_ROW + BLOCK_PADDING * 2 : 0),
      })
    }
    tops.push(y)
    heights.push(Math.max(...row.map((folder) => blocks.get(folder)!.height)))
    y += heights[index] + ROW_GAP
  })

  // Block ke kinaare pe arrows ko barabar failata hai, us order mein jis taraf woh ja rahe hain.
  function port(slot: Slot, side: 'top' | 'bottom', route: (typeof routes)[number]): number {
    const end = (item: (typeof routes)[number]) => (side === 'bottom' ? item.chain[0] : item.chain.at(-1)!)
    const towards = (item: (typeof routes)[number]) =>
      middle(side === 'bottom' ? item.chain[1] : item.chain.at(-2)!)
    const here = routes.filter((item) => end(item) === slot).sort((a, b) => towards(a) - towards(b))
    return slot.x + (slot.width * (here.indexOf(route) + 1)) / (here.length + 1)
  }

  // Compare with at least 10, so a repository with 2 imports per pair isn't all thick arrows.
  const most = Math.max(10, ...pairs.map((pair) => pair.imports))
  const flows = routes.map((route): Flow => {
    const { from, to, imports, back, chain } = route
    const first = blocks.get(back ? to : from)!
    const last = blocks.get(back ? from : to)!
    const width = 1.5 + 5 * Math.sqrt(imports / most)
    const tip = arrowLength(width)
    const lanes = chain.slice(1, -1).flatMap((lane, index) => {
      const row = rowOf.get(first.name)! + 1 + index
      return [
        { x: middle(lane), y: tops[row] },
        { x: middle(lane), y: tops[row] + heights[row] },
      ]
    })
    // The arrowhead sits past the end of the line, so stop the line that much short of the block.
    const points = [
      { x: port(chain[0], 'bottom', route), y: first.y + first.height + (back ? tip : 0) },
      ...lanes,
      { x: port(chain.at(-1)!, 'top', route), y: last.y - (back ? 0 : tip) },
    ]
    const [a, b] = points.slice(-2)
    return {
      from,
      to,
      imports,
      width,
      back,
      d: smooth(back ? points.reverse() : points),
      label: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  })

  const inDiagram = new Set(names)
  return {
    unit,
    blocks: [...blocks.values()],
    flows,
    width: total,
    height: Math.max(0, y - ROW_GAP),
    islands: [...new Set(paths.map(groupOf))]
      .filter((name) => !inDiagram.has(name))
      .map((name) => ({ name, files: filesIn(name).length }))
      .sort((a, b) => b.files - a.files || a.name.localeCompare(b.name)),
  }
}

// Arrow ki nok kitni lambi ho: moti line ke liye badi nok.
export function arrowLength(width: number): number {
  return 6 + width * 1.4
}
