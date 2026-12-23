/**
 * A flowchart of the repository: one block per folder (or per file, in a small
 * repository), and an arrow to each one it imports. Point at a block, or pick it, to follow only its arrows.
 * lib/archLayout.ts decides where everything goes.
 */
import { ArrowRight } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'

import { BLOCK_HEAD, BLOCK_WIDTH, KEY_FILE_ROW, arrowLength, layoutArchitecture } from '../lib/archLayout'
import type { Block, Diagram, Flow } from '../lib/archLayout'
import { buildAreas, folderAt, shortFolder } from '../lib/areas'
import type { FileGraph } from '../lib/graph'

const MARGIN = 20
const ISLANDS = 8

// "1 file", "3 files".
function count(number: number, noun: string): string {
  return `${number.toLocaleString()} ${noun}${number === 1 ? '' : 's'}`
}

// Diagram ko shabdon mein padhta hai: kaunsa folder sabse zyada folders ka sahara hai, aur padhna
// kahan se shuru karein. Yeh ginti se nikla hai, model se nahi. Neeche ki line batati hai ki blocks
// pe click bhi ho sakta hai.
function Summary({ diagram }: { diagram: Diagram }) {
  const users = (block: Block) => diagram.flows.filter((flow) => flow.to === block.name).length
  const plural = `${diagram.unit}s`
  const hub = diagram.blocks.reduce((best, block) => (users(block) > users(best) ? block : best))
  const others = diagram.blocks.length - 1
  const entries = diagram.blocks.filter((block) => block.isEntry)
  return (
    <div className="max-w-[68ch]">
      <p className="text-ink-muted">
        <Mono>{hub.name}</Mono> carries the most:{' '}
        {others === 1
          ? `the other ${diagram.unit} imports it`
          : `${users(hub) === others ? `all ${others}` : `${users(hub)} of the ${others}`} other ${plural} import it`}
        .{' '}
        {entries.length > 0 && (
          <>
            No other {diagram.unit} imports{' '}
            {entries.slice(0, 3).map((block, index) => (
              <span key={block.name}>
                {index > 0 && (index === Math.min(entries.length, 3) - 1 && entries.length <= 3 ? ' or ' : ', ')}
                <Mono>{block.name}</Mono>
              </span>
            ))}
            {entries.length > 3 && ` or ${entries.length - 3} more`}, so {entries.length === 1 ? 'it is a good place' : 'they are good places'} to start reading.
          </>
        )}
      </p>
      <p className="mt-1.5 text-[13px] text-ink-faint">
        Pick a {diagram.unit} to see what it imports and what imports it.
      </p>
    </div>
  )
}

// Vaakya ke beech folder ya file ka naam.
function Mono({ children }: { children: string }) {
  return <span className="font-mono text-[0.92em] text-ink">{children}</span>
}

// Chune hue folder ke rishte: kaun ise import karta hai aur yeh kise. Har naam pe click karke us
// folder pe ja sakte ho.
function Neighbours({
  label,
  empty,
  items,
  onPick,
}: {
  label: string
  empty: string
  items: { name: string; imports: number; color: string }[]
  onPick: (name: string) => void
}) {
  return (
    <div>
      <h3 className="text-[13px] font-normal text-ink-muted">{items.length > 0 ? label : empty}</h3>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {items.map((item) => (
          <li key={item.name}>
            <button
              type="button"
              onClick={() => onPick(item.name)}
              className="flex items-center gap-2 rounded font-mono text-[13px] hover:underline"
            >
              <span className="h-3 w-4 rounded-[2px]" style={{ background: item.color }} aria-hidden="true" />
              {item.name}
              <span className="text-ink-faint tabular-nums">{item.imports}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Ek folder ka block: rang uske main folder ka, naam, files ki ginti, aur woh files jinhe doosre
// folders sabse zyada import karte hain. File pe click karo toh Map us file pe khulta hai. Chhote
// repo mein block khud ek file hota hai, tab naam ke neeche uska folder likha hota hai.
function DiagramBlock({
  block,
  unit,
  onOpenFile,
  color,
  picked,
  faded,
  onPick,
  onPoint,
}: {
  block: Block
  unit: Diagram['unit']
  onOpenFile: (path: string) => void
  color: string
  picked: boolean
  faded: boolean
  onPick: () => void
  onPoint: (inside: boolean) => void
}) {
  return (
    <div
      onMouseEnter={() => onPoint(true)}
      onMouseLeave={() => onPoint(false)}
      className={`land absolute overflow-hidden rounded-md font-mono transition-opacity duration-150 ${
        picked ? 'outline-2 outline-offset-2 outline-accent' : ''
      } ${faded ? 'opacity-30' : ''}`}
      style={
        {
          '--tint': color,
          left: block.x + MARGIN,
          top: block.y + MARGIN,
          width: BLOCK_WIDTH,
          height: block.height,
        } as CSSProperties
      }
    >
      <button
        type="button"
        onClick={onPick}
        aria-pressed={picked}
        className="land-head block w-full px-3 text-left focus-visible:-outline-offset-2"
        style={{ height: BLOCK_HEAD }}
      >
        <span className="block truncate text-[13px] font-semibold" title={block.name}>
          {unit === 'file' ? block.name.split('/').pop() : shortFolder(block.name, 20)}
        </span>
        <span className="block truncate font-sans text-[12px]">
          {unit === 'file' ? folderAt(block.name, 9) : count(block.files, 'file')}
        </span>
      </button>
      {block.keyFiles.length > 0 && (
        <ul className="py-1.5 text-[12px]">
          {block.keyFiles.map(([path, users]) => (
            <li key={path}>
              <button
                type="button"
                onClick={() => onOpenFile(path)}
                title={`${path}, imported by ${count(users, 'file')} in other folders`}
                className="flex w-full items-center gap-2 px-3 text-left hover:bg-ink/8"
                style={{ height: KEY_FILE_ROW }}
              >
                <span className="min-w-0 flex-1 truncate">{path.split('/').pop()}</span>
                <span className="text-ink-muted tabular-nums">{users}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Architecture ka flowchart: SVG arrows ke upar HTML blocks (taaki buttons aur links asli rahein).
// Folder pe pointer le jao toh sirf uske arrows dikhte hain; click karo toh upar uski jaankari.
// `onOpenFile` file ko map pe kholta hai: app mein Map page pe, front page pe wahin window mein.
export function ArchitectureDiagram({
  graph,
  onOpenFile,
}: {
  graph: FileGraph
  onOpenFile: (path: string) => void
}) {
  const [everything, setEverything] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  const markerId = useId()
  const areas = useMemo(() => buildAreas(graph), [graph])
  // Tests aur examples project ko use karte hain, uska hissa nahi hote; shuru mein chhupe rehte hain.
  const extras = useMemo(
    () =>
      new Set(
        [...graph.files.values()]
          .filter((file) => file.role === 'tests' || file.role === 'examples')
          .map((file) => file.path),
      ),
    [graph],
  )
  const diagram = useMemo(
    () => layoutArchitecture(graph, (path) => !everything && extras.has(path)),
    [graph, everything, extras],
  )

  // Folder ka rang: Map page wala hi. "hooks/band" ko bhi "hooks" ka rang milta hai.
  const colorOf = (name: string) => {
    const path = diagram.unit === 'file' ? name : name === '(root)' ? 'file' : `${name}/file`
    return areas.areaOf(path).color
  }
  const chosen = diagram.blocks.find((block) => block.name === picked)
  const focus = pointed ?? chosen?.name ?? null
  const touches = (flow: Flow) => flow.from === focus || flow.to === focus
  const near = new Set(diagram.flows.filter(touches).flatMap((flow) => [flow.from, flow.to]))
  const byImports = [...diagram.flows].sort((a, b) => b.imports - a.imports)

  return (
    <section aria-label="Architecture diagram">
      <div className="flex min-h-28 flex-wrap items-start justify-between gap-x-10 gap-y-3 pb-5">
        <div className="min-w-0 flex-1 basis-80" aria-live="polite">
          {chosen ? (
            <div className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
              <Neighbours
                label={`${shortFolder(chosen.name, 24)} is imported by`}
                empty={`Nothing else here imports ${chosen.name}`}
                items={byImports
                  .filter((flow) => flow.to === chosen.name)
                  .map((flow) => ({ name: flow.from, imports: flow.imports, color: colorOf(flow.from) }))}
                onPick={setPicked}
              />
              <Neighbours
                label={`${shortFolder(chosen.name, 24)} imports`}
                empty={`${chosen.name} imports nothing else here`}
                items={byImports
                  .filter((flow) => flow.from === chosen.name)
                  .map((flow) => ({ name: flow.to, imports: flow.imports, color: colorOf(flow.to) }))}
                onPick={setPicked}
              />
              {diagram.unit === 'file' && (
                <button
                  type="button"
                  onClick={() => onOpenFile(chosen.name)}
                  className="w-fit text-[13px] underline underline-offset-2 hover:text-accent"
                >
                  Open {chosen.name.split('/').pop()} on the map
                </button>
              )}
            </div>
          ) : (
            diagram.blocks.length > 0 && <Summary diagram={diagram} />
          )}
        </div>
        {extras.size > 0 && (
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-muted">
            <input
              type="checkbox"
              checked={everything}
              onChange={(event) => setEverything(event.target.checked)}
              className="size-4 accent-(--color-accent)"
            />
            Show tests and examples ({extras.size})
          </label>
        )}
      </div>

      {diagram.blocks.length + diagram.islands.length > 0 && (
        <>
          <div className="sea overflow-x-auto rounded-lg border border-line-strong">
            <div
              className="relative mx-auto"
              style={{ width: diagram.width + MARGIN * 2, height: diagram.height + MARGIN * 2 }}
            >
              <svg className="absolute inset-0 size-full" aria-hidden="true">
                <g transform={`translate(${MARGIN} ${MARGIN})`}>
                  {diagram.flows.map((flow, index) => {
                    const size = arrowLength(flow.width)
                    return (
                      <g
                        key={`${flow.from}>${flow.to}`}
                        className="transition-opacity duration-150"
                        opacity={focus && !touches(flow) ? 0.08 : 1}
                      >
                        <marker
                          id={`${markerId}-${index}`}
                          viewBox="0 0 10 10"
                          refY="5"
                          markerWidth={size}
                          markerHeight={size}
                          markerUnits="userSpaceOnUse"
                          orient="auto"
                        >
                          <path d="M0 0 10 5 0 10Z" fill={colorOf(flow.from)} />
                        </marker>
                        <path
                          d={flow.d}
                          fill="none"
                          stroke={colorOf(flow.from)}
                          strokeWidth={flow.width}
                          strokeDasharray={flow.back ? '7 5' : undefined}
                          markerEnd={`url(#${markerId}-${index})`}
                        />
                        <text
                          x={flow.label.x}
                          y={flow.label.y + 4}
                          textAnchor="middle"
                          className="fill-ink text-[12px] font-medium tabular-nums"
                          stroke="var(--sea)"
                          strokeWidth="6"
                          strokeLinejoin="round"
                          paintOrder="stroke"
                        >
                          {diagram.unit === 'folder' && flow.imports}
                        </text>
                      </g>
                    )
                  })}
                </g>
              </svg>
              {diagram.blocks.map((block) => (
                <DiagramBlock
                  key={block.name}
                  unit={diagram.unit}
                  block={block}
                  onOpenFile={onOpenFile}
                  color={colorOf(block.name)}
                  picked={block.name === picked}
                  faded={focus !== null && block.name !== focus && !near.has(block.name)}
                  onPick={() => setPicked(block.name === picked ? null : block.name)}
                  onPoint={(inside) => setPointed(inside ? block.name : null)}
                />
              ))}
            </div>
            {diagram.islands.length > 0 && (
              <div className="sticky left-0 flex flex-wrap items-center gap-2 px-5 pt-2 pb-6 text-[12px]">
                <span className="mr-2 text-ink-muted">On their own, sharing no imports with the rest</span>
                {diagram.islands.slice(0, ISLANDS).map((island) => (
                  <span
                    key={island.name}
                    className="land-head rounded px-2 py-1"
                    style={{ '--tint': colorOf(island.name) } as CSSProperties}
                  >
                    <span className="font-mono font-semibold">{island.name}</span>{' '}
                    {diagram.unit === 'folder' && count(island.files, 'file')}
                  </span>
                ))}
                {diagram.islands.length > ISLANDS && (
                  <span className="text-ink-muted">and {diagram.islands.length - ISLANDS} more</span>
                )}
              </div>
            )}
          </div>
          <p className="mt-3 max-w-[80ch] text-[13px] text-ink-muted">
            An arrow points from a {diagram.unit} to one it imports.
            {diagram.unit === 'folder' &&
              ' Its number and thickness show how many imports. Inside a block are the files other folders import most.'}
            {diagram.flows.some((flow) => flow.back) &&
              ` A dashed arrow runs back up: those ${diagram.unit}s depend on each other.`}
          </p>
          <details className="mt-3 text-[13px]">
            <summary className="w-fit cursor-pointer text-ink-muted hover:text-ink">
              Read it as a list
            </summary>
            <ul className="mt-2 columns-1 gap-10 sm:columns-2">
              {byImports.map((flow) => (
                <li key={`${flow.from}>${flow.to}`} className="flex items-center gap-2 py-1 font-mono">
                  {flow.from}
                  <ArrowRight className="size-3 shrink-0 text-ink-faint" aria-label="imports" />
                  {flow.to}
                  <span className="ml-auto text-ink-faint tabular-nums">{flow.imports}</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  )
}
