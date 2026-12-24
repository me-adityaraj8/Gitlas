/**
 * Works out what the dependency map draws, with no React in it, in three steps:
 *  1. plan: which files to show, as columns read from left to right, and their links;
 *  2. place: one card per folder in each column;
 *  3. connect: a curve per link, from wherever the cards are now (they can be dragged
 *     and collapsed).
 */
import type { FileGraph } from './graph'
import { impactOfAll } from './graph'
import type { FileRole } from './types'

export type Link = [from: string, to: string]

/** `hidden` counts the files left out to keep the drawing readable. */
export type MapPlan = { columns: string[][]; links: Link[]; hidden: number }

export type Card = {
  key: string
  folder: string
  x: number
  y: number
  height: number
  files: string[]
}
/** `ends` lists every import a curve stands for: several when a card is collapsed. */
export type Curve = { key: string; ends: Link[]; d: string }
export type Point = { x: number; y: number }

export const CARD_WIDTH = 188
export const HEAD_HEIGHT = 36
export const ROW_HEIGHT = 28

const CARD_PADDING = 6
const COLUMN_GAP = 60
const CARD_GAP = 22
const PER_COLUMN = 10
const OVERVIEW_FILES = 28
const OVERVIEW_COLUMNS = 4

// File ka folder nikalta hai; root wali files ke liye "/" deta hai. Map pe har folder ek card hai.
function folderOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash < 0 ? '/' : path.slice(0, slash)
}

// Lambe columns ko chhota karta hai aur ginta hai kitni files chhooti, taaki "7 more" bol sakein.
// Jin links ka koi sira map pe nahi bacha, woh bhi hat jaate hain.
function trim(columns: string[][], links: Link[], perColumn: number): MapPlan {
  const kept = columns.map((column) => column.slice(0, perColumn)).filter((column) => column.length > 0)
  const shown = new Set(kept.flat())
  return {
    columns: kept,
    links: links.filter(([from, to]) => shown.has(from) && shown.has(to)),
    hidden: columns.flat().length - shown.size,
  }
}

// Explorer mein category chuni ho (jaise Tests) toh map pe bhi wahi files rakhta hai. Chuni hui file
// hamesha rehti hai, warna map ka matlab hi nahi bachega.
function keepRole(graph: FileGraph, columns: string[][], role: FileRole | null, selected: string) {
  if (!role) return columns
  return columns.map((column) =>
    column.filter((path) => path === selected || graph.files.get(path)?.role === role),
  )
}

// Dependencies view ka plan: left mein jo file ko import karte hain, beech mein file, right mein jo
// woh import karti hai.
export function planDependencies(graph: FileGraph, path: string, role: FileRole | null = null): MapPlan {
  const importers = (graph.importedBy.get(path) ?? []).filter((item) => item !== path)
  const imports = (graph.files.get(path)?.imports ?? []).filter(
    (item) => item !== path && graph.files.has(item),
  )
  const links: Link[] = [
    ...importers.map((item): Link => [item, path]),
    ...imports.map((item): Link => [path, item]),
  ]
  // Two files that import each other appear once, on the left, with a link each way.
  const right = imports.filter((item) => !importers.includes(item))
  return trim(keepRole(graph, [importers, [path], right], role, path), links, PER_COLUMN)
}

// Impact view ka plan: left mein badli hui file, phir ek kadam door wali, phir do kadam... yaani
// badlaav lehar ki tarah left se right failta hai. 3 ya zyada kadam wali ek hi column mein.
export function planImpact(graph: FileGraph, path: string, role: FileRole | null = null): MapPlan {
  const { columns, links } = spreadFrom(graph, [path])
  return trim(keepRole(graph, columns, role, path), links, PER_COLUMN)
}

// Pull request ka plan: Impact jaisa hi, bas pehle column mein ek ki jagah saari badli hui files.
export function planChanges(graph: FileGraph, paths: string[]): MapPlan {
  const { columns, links } = spreadFrom(graph, paths)
  return trim(columns, links, PER_COLUMN)
}

// Badli hui files se asar kitne kadam door tak jaata hai, usse columns aur links banata hai. Impact
// aur pull request dono ke map isi se bante hain.
function spreadFrom(graph: FileGraph, paths: string[]): { columns: string[][]; links: Link[] } {
  const columns: string[][] = [paths, [], [], []]
  const links: Link[] = []
  for (const item of impactOfAll(graph, paths)) {
    columns[Math.min(item.depth, 3)].push(item.path)
    links.push([item.via ?? paths[0], item.path])
  }
  return { columns, links }
}

// Koi file chuni na ho tab poore repo ki jhalak: sabse zyada judi hui files, tests aur examples ke
// bina (ya sirf chuni category ki files). Har file apne importer se right mein rakhi jaati hai,
// isliye entry points left mein aate hain. Rounds ki seema hai taaki circular imports pe na atke.
export function planOverview(graph: FileGraph, role: FileRole | null = null): MapPlan {
  const all = [...graph.files.values()].filter((file) => !role || file.role === role)
  const main = all.filter((file) => file.role !== 'tests' && file.role !== 'examples')
  const pool = main.length > 0 ? main : all
  // Kitne links is file ko chhoote hain, dono taraf ke mila ke.
  const linkCount = (path: string) =>
    (graph.importedBy.get(path)?.length ?? 0) + (graph.files.get(path)?.imports.length ?? 0)
  const chosen = pool
    .map((file) => file.path)
    .sort((a, b) => linkCount(b) - linkCount(a) || a.localeCompare(b))
    .slice(0, OVERVIEW_FILES)

  const inside = new Set(chosen)
  const links = chosen.flatMap((from) =>
    (graph.files.get(from)?.imports ?? [])
      .filter((to) => inside.has(to) && to !== from)
      .map((to): Link => [from, to]),
  )
  const column = new Map(chosen.map((path) => [path, 0]))
  for (let round = 1; round < OVERVIEW_COLUMNS; round++) {
    for (const [from, to] of links) {
      const next = Math.min((column.get(from) ?? 0) + 1, OVERVIEW_COLUMNS - 1)
      if (next > (column.get(to) ?? 0)) column.set(to, next)
    }
  }
  const columns = Array.from({ length: OVERVIEW_COLUMNS }, (_, index) =>
    chosen.filter((path) => column.get(path) === index).sort(),
  )
  // With no links at all everything lands in one column, so deal the files out evenly instead.
  const spread = links.length > 0 ? columns : columns.map((_, i) => chosen.filter((_, n) => n % OVERVIEW_COLUMNS === i))
  return { ...trim(spread, links, OVERVIEW_FILES), hidden: all.length - chosen.length }
}

// Plan ko cards mein badalta hai: har column mein folder ke cards upar se neeche, aur column beech
// mein (vertically centered).
export function placeCards(plan: MapPlan): Card[] {
  const stacks = plan.columns.map((column) => {
    const folders = new Map<string, string[]>()
    for (const path of column) {
      const folder = folderOf(path)
      folders.set(folder, [...(folders.get(folder) ?? []), path])
    }
    return [...folders].map(([folder, files]) => ({
      folder,
      files,
      height: HEAD_HEIGHT + files.length * ROW_HEIGHT + CARD_PADDING * 2,
    }))
  })
  const stackHeights = stacks.map((stack) =>
    stack.reduce((sum, card) => sum + card.height + CARD_GAP, -CARD_GAP),
  )
  const tallest = Math.max(0, ...stackHeights)
  return stacks.flatMap((stack, index) => {
    let y = (tallest - stackHeights[index]) / 2
    return stack.map((card) => {
      const placed = { key: `${index}:${card.folder}`, x: index * (CARD_WIDTH + COLUMN_GAP), y, ...card }
      y += card.height + CARD_GAP
      return placed
    })
  })
}

// Cards jahan abhi hain (drag ke baad bhi) wahan se har link ki curve banata hai. Card band ho toh
// line uske header pe judti hai, aur ek jaisi kai lines mil ke ek ban jaati hain.
export function connectCards(cards: Card[], links: Link[], collapsed: Set<string>): Curve[] {
  const spots = new Map<string, Point & { id: string }>() // each file: left edge, middle of its row
  for (const card of cards) {
    const closed = collapsed.has(card.key)
    card.files.forEach((path, row) => {
      const y = closed ? HEAD_HEIGHT / 2 : HEAD_HEIGHT + CARD_PADDING + (row + 0.5) * ROW_HEIGHT
      spots.set(path, { x: card.x, y: card.y + y, id: closed ? card.key : path })
    })
  }
  const curves = new Map<string, Curve>()
  for (const link of links) {
    const start = spots.get(link[0])
    const end = spots.get(link[1])
    if (!start || !end || start.id === end.id) continue // both inside one collapsed card
    const key = `${start.id}>${end.id}`
    const same = curves.get(key)
    if (same) same.ends.push(link)
    else curves.set(key, { key, ends: [link], d: curvePath(start, end) })
  }
  return [...curves.values()]
}

// Do files ke beech ki S-shaped line. Target right mein ho toh card ke right kinaare se left kinaare
// tak; same column ya peeche ho toh right side se ghoom ke jaati hai, taaki cards ke upar na chadhe.
function curvePath(start: Point, end: Point): string {
  const fromX = start.x + CARD_WIDTH
  if (end.x > fromX) {
    const bend = Math.max(24, (end.x - fromX) / 2)
    return `M${fromX} ${start.y} C${fromX + bend} ${start.y} ${end.x - bend} ${end.y} ${end.x} ${end.y}`
  }
  const toX = end.x + CARD_WIDTH
  const out = Math.max(fromX, toX) + 48
  return `M${fromX} ${start.y} C${out} ${start.y} ${out} ${end.y} ${toX} ${end.y}`
}

// Saare cards ko gherne wala dabba. "Fit" button isi se zoom aur jagah tay karta hai.
export function boundsOf(cards: Card[], collapsed: Set<string>) {
  const left = Math.min(...cards.map((card) => card.x))
  const top = Math.min(...cards.map((card) => card.y))
  const right = Math.max(...cards.map((card) => card.x + CARD_WIDTH))
  const bottom = Math.max(
    ...cards.map((card) => card.y + (collapsed.has(card.key) ? HEAD_HEIGHT : card.height)),
  )
  return { left, top, width: right - left, height: bottom - top }
}
