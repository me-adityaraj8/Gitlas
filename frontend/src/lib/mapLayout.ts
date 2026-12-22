/**
 * Works out what the dependency map draws, with no React in it. First pick the
 * files, as columns read from left to right, and the links between them; then
 * place them: one card per folder in each column, and a curve per link.
 */
import type { FileGraph } from './graph'
import { impactOf } from './graph'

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
export type Curve = { key: string; from: string; to: string; d: string }
export type MapDrawing = { cards: Card[]; curves: Curve[]; width: number; height: number }

export const CARD_WIDTH = 184
export const HEAD_HEIGHT = 36
export const ROW_HEIGHT = 28

const CARD_PADDING = 6
const COLUMN_GAP = 60
const CARD_GAP = 22
const MARGIN = 16
const LOOP_ROOM = 24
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

// Dependencies view ka plan: left mein jo file ko import karte hain, beech mein file, right mein jo
// woh import karti hai.
export function planDependencies(graph: FileGraph, path: string): MapPlan {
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
  return trim([importers, [path], right], links, PER_COLUMN)
}

// Impact view ka plan: left mein badli hui file, phir ek kadam door wali, phir do kadam... yaani
// badlaav lehar ki tarah left se right failta hai. 3 ya zyada kadam wali ek hi column mein.
export function planImpact(graph: FileGraph, path: string): MapPlan {
  const columns: string[][] = [[path], [], [], []]
  const links: Link[] = []
  for (const item of impactOf(graph, path)) {
    columns[Math.min(item.depth, 3)].push(item.path)
    links.push([item.via ?? path, item.path])
  }
  return trim(columns, links, PER_COLUMN)
}

// Koi file chuni na ho tab poore repo ki jhalak: sabse zyada judi hui files, tests aur examples ke
// bina. Har file apne importer se right mein rakhi jaati hai, isliye entry points left mein aate
// hain. Rounds ki seema hai taaki circular imports pe loop na atke.
export function planOverview(graph: FileGraph): MapPlan {
  const all = [...graph.files.values()]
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
  return { ...trim(columns, links, OVERVIEW_FILES), hidden: all.length - chosen.length }
}

// Plan ko pixels mein badalta hai: har column mein folder ke cards upar se neeche, column beech mein
// (vertically centered), aur har link ke liye ek SVG curve.
export function drawMap(plan: MapPlan): MapDrawing {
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

  const cards: Card[] = []
  const spots = new Map<string, { x: number; y: number }>() // each file's row: left edge, middle
  stacks.forEach((stack, index) => {
    const x = MARGIN + index * (CARD_WIDTH + COLUMN_GAP)
    let y = MARGIN + (tallest - stackHeights[index]) / 2
    for (const card of stack) {
      cards.push({ key: `${index}:${card.folder}`, x, y, ...card })
      card.files.forEach((path, row) => {
        spots.set(path, { x, y: y + HEAD_HEIGHT + CARD_PADDING + (row + 0.5) * ROW_HEIGHT })
      })
      y += card.height + CARD_GAP
    }
  })

  const curves = plan.links.flatMap(([from, to]) => {
    const start = spots.get(from)
    const end = spots.get(to)
    return start && end ? [{ key: `${from}>${to}`, from, to, d: curve(start, end) }] : []
  })
  // Links that loop back around the last column need room on its right.
  const last = MARGIN + (stacks.length - 1) * (CARD_WIDTH + COLUMN_GAP)
  const loops = plan.links.some(([from, to]) => spots.get(from)?.x === last && spots.has(to))
  return {
    cards,
    curves,
    width:
      (loops ? LOOP_ROOM : 0) +
      MARGIN * 2 + stacks.length * CARD_WIDTH + Math.max(0, stacks.length - 1) * COLUMN_GAP,
    height: MARGIN * 2 + tallest,
  }
}

// Do files ke beech ki S-shaped line. Target right mein ho toh card ke right kinaare se left kinaare
// tak; same column ya peeche ho toh right side se ghoom ke jaati hai, taaki cards ke upar na chadhe.
function curve(start: { x: number; y: number }, end: { x: number; y: number }): string {
  const fromX = start.x + CARD_WIDTH
  if (end.x > start.x) {
    const bend = (end.x - fromX) / 2
    return `M${fromX} ${start.y} C${fromX + bend} ${start.y} ${end.x - bend} ${end.y} ${end.x} ${end.y}`
  }
  const toX = end.x + CARD_WIDTH
  const out = Math.max(fromX, toX) + 44
  return `M${fromX} ${start.y} C${out} ${start.y} ${out} ${end.y} ${toX} ${end.y}`
}
