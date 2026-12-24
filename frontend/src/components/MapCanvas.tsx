/**
 * Draws a dependency map you can handle: drag a folder card to move it, collapse
 * it, drag the background to pan, and zoom or fit from the corner controls.
 * lib/mapLayout.ts decides where cards start and how links curve.
 *
 * Give it a new `key` for a new plan: its zoom, moved cards and collapsed folders
 * then start fresh.
 */
import { ChevronDown, Maximize, Minimize, Minus, Plus, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react'

import { AREA_COLORS, buildAreas, shortFolder } from '../lib/areas'
import type { FileGraph } from '../lib/graph'
import { CARD_WIDTH, HEAD_HEIGHT, ROW_HEIGHT, boundsOf, connectCards, placeCards } from '../lib/mapLayout'
import type { Curve, MapPlan, Point } from '../lib/mapLayout'
import { RoleIcon } from './RoleIcon'

type Camera = Point & { zoom: number }

const MIN_ZOOM = 0.35
const MAX_ZOOM = 2
const FIT_PADDING = 36
const CONTROLS_ROOM = 24 // extra space at the bottom, where the legend and the zoom buttons sit
const FIT_FLOOR = 0.6 // smaller than this and file names stop being readable

const FULL_SCREEN_ZOOM = 1.6 // small maps may grow this much to fill a full screen

const IMPORTS = 'var(--color-accent)'
const IMPORTED_BY = 'var(--color-water)'
const QUIET = 'var(--color-ink-faint)'
const LINE_COLORS = [IMPORTS, IMPORTED_BY, QUIET, ...AREA_COLORS]

// Zoom ko seema ke andar rakhta hai, taaki map na gayab ho na bahut bada.
function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

// Chuni file (ya pull request ki badli files) wali line ka rang: jo wahan se nikalti hai woh accent
// rang ki, jo wahan pahunchti hai woh --color-water ki, baaki halki.
function focusColor(curve: Curve, focus: Set<string>): string {
  if (curve.ends.some(([from]) => focus.has(from))) return IMPORTS
  if (curve.ends.some(([, to]) => focus.has(to))) return IMPORTED_BY
  return QUIET
}

// Dependency map ka canvas. Lines SVG mein aur cards HTML mein hain, taaki har file asli button rahe
// (keyboard aur screen reader ke liye). `camera` batata hai hum map ka kaunsa hissa dekh rahe hain;
// `moved` mein har card kitna khiska hai; `collapsed` mein band folders.
export function MapCanvas({
  plan,
  graph,
  selected,
  changed,
  onOpen,
  view = 'dependencies',
  wheelPans = false,
  full = false,
  onFull,
  className = '',
}: {
  plan: MapPlan
  graph: FileGraph
  selected: string | null
  /** The files a pull request changes, lit up together when no single file is selected. */
  changed?: string[]
  onOpen: (path: string) => void
  view?: 'dependencies' | 'impact'
  /** Let the wheel pan the map. Leave off where the page itself needs to scroll. */
  wheelPans?: boolean
  full?: boolean
  /** Shows a full screen button. The page decides what fills the screen. */
  onFull?: () => void
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const touched = useRef(false) // once the user moves the map, resizing stops re-fitting it
  const drag = useRef<{ card: string | null; x: number; y: number } | null>(null)
  const [camera, setCamera] = useState<Camera>({ x: FIT_PADDING, y: FIT_PADDING, zoom: 1 })
  const [moved, setMoved] = useState<Record<string, Point>>({})
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [pointed, setPointed] = useState<string[] | null>(null) // files under the pointer
  const markerId = useId()
  const areas = useMemo(() => buildAreas(graph), [graph])
  const focus = useMemo(() => {
    const lit = selected ? [selected] : changed
    return lit ? new Set(lit) : null
  }, [selected, changed])

  const placed = useMemo(() => placeCards(plan), [plan])
  const cards = useMemo(
    () =>
      placed.map((card) => ({
        ...card,
        x: card.x + (moved[card.key]?.x ?? 0),
        y: card.y + (moved[card.key]?.y ?? 0),
      })),
    [placed, moved],
  )
  const curves = useMemo(() => connectCards(cards, plan.links, collapsed), [cards, plan, collapsed])

  // Diye gaye cards ko box mein beechon-beech bithata hai. Bahut bada map ho toh padhne layak zoom
  // pe rukta hai aur left kinaare se shuru karta hai.
  const fitTo = useCallback((target: typeof placed, closed: Set<string>) => {
    if (!box.current || target.length === 0) return
    const { clientWidth } = box.current
    const clientHeight = box.current.clientHeight - CONTROLS_ROOM
    const area = boundsOf(target, closed)
    const zoom = Math.max(
      FIT_FLOOR,
      Math.min(
        full ? FULL_SCREEN_ZOOM : 1,
        (clientWidth - FIT_PADDING * 2) / area.width,
        (clientHeight - FIT_PADDING * 2) / area.height,
      ),
    )
    // Beech mein rakhta hai, par shuruaat ka kinaara kabhi box ke bahar nahi jaane deta.
    const centre = (room: number, size: number, start: number) =>
      Math.max(FIT_PADDING / 2, (room - size * zoom) / 2) - start * zoom
    setCamera({
      zoom,
      x: centre(clientWidth, area.width, area.left),
      y: centre(clientHeight, area.height, area.top),
    })
  }, [full])

  // Fit once the size is known, and again when it changes, until the user takes over.
  useLayoutEffect(() => {
    fitTo(placed, new Set())
    if (!box.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (!touched.current) fitTo(placed, new Set())
    })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [placed, fitTo])

  // Kisi point ko apni jagah rakhte hue zoom karta hai (default: box ka beech), jaise maps mein.
  const zoomBy = useCallback((factor: number, at?: Point) => {
    touched.current = true
    const pivot = at ?? {
      x: (box.current?.clientWidth ?? 0) / 2,
      y: (box.current?.clientHeight ?? 0) / 2,
    }
    setCamera((now) => {
      const zoom = clampZoom(now.zoom * factor)
      const ratio = zoom / now.zoom
      return { zoom, x: pivot.x - (pivot.x - now.x) * ratio, y: pivot.y - (pivot.y - now.y) * ratio }
    })
  }, [])

  // React's onWheel can't stop the page from scrolling, so listen on the element itself.
  useEffect(() => {
    const element = box.current
    if (!element) return
    // Ctrl/Cmd ke saath wheel (ya trackpad pinch) zoom karta hai; `wheelPans` ho toh sada wheel map
    // ko khiskata hai.
    function onWheel(event: WheelEvent) {
      const pinch = event.ctrlKey || event.metaKey
      if (!pinch && !wheelPans) return
      event.preventDefault()
      if (pinch) {
        const area = element!.getBoundingClientRect()
        zoomBy(Math.exp(-event.deltaY * 0.01), { x: event.clientX - area.left, y: event.clientY - area.top })
      } else {
        touched.current = true
        setCamera((now) => ({ ...now, x: now.x - event.deltaX, y: now.y - event.deltaY }))
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [wheelPans, zoomBy])

  // Card ko dx, dy khiskata hai (map ke pixels mein).
  function moveCard(key: string, dx: number, dy: number) {
    touched.current = true
    setMoved((now) => ({ ...now, [key]: { x: (now[key]?.x ?? 0) + dx, y: (now[key]?.y ?? 0) + dy } }))
  }

  // Drag shuru: card ka header pakda toh card (key), khaali jagah pakdi toh poora map (null).
  function startDrag(event: PointerEvent<HTMLElement>, card: string | null) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { card, x: event.clientX, y: event.clientY }
  }

  // Drag ke dauraan pointer jitna hila utna card ya map hilta hai. Card ke liye zoom se bhaag dete
  // hain, taaki woh ungli ke theek neeche rahe.
  function continueDrag(event: PointerEvent<HTMLElement>) {
    const now = drag.current
    if (!now) return
    const dx = event.clientX - now.x
    const dy = event.clientY - now.y
    drag.current = { ...now, x: event.clientX, y: event.clientY }
    if (now.card) moveCard(now.card, dx / camera.zoom, dy / camera.zoom)
    else {
      touched.current = true
      setCamera((old) => ({ ...old, x: old.x + dx, y: old.y + dy }))
    }
  }

  // Drag khatam.
  function endDrag() {
    drag.current = null
  }

  // Folder ko band ya khol deta hai.
  function toggle(key: string) {
    setCollapsed((now) => {
      const next = new Set(now)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }

  // Keyboard se card hilana: arrow keys, kyunki har koi mouse se drag nahi kar sakta.
  function onHeaderKey(event: KeyboardEvent, key: string) {
    const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key]
    if (!step) return
    event.preventDefault()
    moveCard(key, step[0], step[1])
  }

  // Sab kuch shuru jaisa: cards apni jagah, folders khule, map fit.
  function reset() {
    setMoved({})
    setCollapsed(new Set())
    touched.current = false
    fitTo(placed, new Set())
  }

  // Pointer kisi file ya folder pe ho toh uske padosi (jo usse seedhe jude hain) nikalta hai, taaki
  // baaki sab halka ho jaaye aur uljhi lines mein se ek raasta saaf dikhe.
  const near = useMemo(() => {
    if (!pointed) return null
    const touching = plan.links.filter((link) => link.some((path) => pointed.includes(path)))
    return new Set([...pointed, ...touching.flat()])
  }, [pointed, plan])

  const rearranged = Object.keys(moved).length > 0 || collapsed.size > 0
  const dragHandlers = { onPointerMove: continueDrag, onPointerUp: endDrag, onPointerCancel: endDrag }

  return (
    <div
      ref={box}
      onPointerDown={(event) => startDrag(event, null)}
      {...dragHandlers}
      className={`sea @container relative cursor-grab touch-pan-y overflow-hidden select-none active:cursor-grabbing ${className}`}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}
      >
        <svg width="1" height="1" className="absolute overflow-visible" aria-hidden="true">
          <defs>
            {LINE_COLORS.map((color, index) => (
              <marker
                key={color}
                id={`${markerId}-${index}`}
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="8"
                markerHeight="8"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M0 0.8 8 4 0 7.2Z" fill={color} />
              </marker>
            ))}
          </defs>
          {curves.map((curve) => {
            const color = focus
              ? focusColor(curve, focus)
              : areas.areaOf(curve.ends[0][0]).color
            const away = pointed && !curve.ends.some((link) => link.some((path) => pointed.includes(path)))
            return (
              <path
                key={curve.key}
                d={curve.d}
                fill="none"
                stroke={color}
                strokeWidth={color === QUIET ? 1.25 : 1.75}
                opacity={away ? 0.1 : color === QUIET ? 0.55 : 0.85}
                className="transition-opacity duration-150"
                markerEnd={`url(#${markerId}-${LINE_COLORS.indexOf(color)})`}
              />
            )
          })}
        </svg>
        {cards.map((card) => {
          const closed = collapsed.has(card.key)
          const holdsSelected = selected !== null && card.files.includes(selected)
          return (
            <div
              key={card.key}
              onPointerDown={(event) => event.stopPropagation()}
              className={`land absolute cursor-default overflow-hidden rounded-md font-mono text-[12px] transition-opacity duration-150 ${
                holdsSelected ? 'outline-2 outline-offset-2 outline-accent' : ''
              } ${near && !card.files.some((path) => near.has(path)) ? 'opacity-35' : ''}`}
              style={
                {
                  '--tint': areas.areaOf(card.files[0]).color,
                  left: card.x,
                  top: card.y,
                  width: CARD_WIDTH,
                  height: closed ? HEAD_HEIGHT : card.height,
                } as CSSProperties
              }
            >
              <div
                onPointerDown={(event) => startDrag(event, card.key)}
                {...dragHandlers}
                onMouseEnter={() => setPointed(card.files)}
                onMouseLeave={() => setPointed(null)}
                className="land-head flex cursor-grab touch-none items-center gap-1.5 pr-3 pl-1.5 active:cursor-grabbing"
                style={{ height: HEAD_HEIGHT }}
              >
                <button
                  type="button"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => toggle(card.key)}
                  onKeyDown={(event) => onHeaderKey(event, card.key)}
                  aria-expanded={!closed}
                  aria-label={`Folder ${card.folder}`}
                  title="Click to open or close. Arrow keys move the card."
                  className="grid size-6 shrink-0 place-items-center rounded-md hover:bg-(--land-ink)/12"
                >
                  <ChevronDown
                    className={`size-3.5 transition-transform ${closed ? '-rotate-90' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <span className="min-w-0 flex-1 truncate font-semibold" title={card.folder}>
                  {shortFolder(card.folder, 17)}
                </span>
                <span className="tabular-nums opacity-85">{card.files.length}</span>
              </div>
              {!closed && (
                <ul className="py-1.5">
                  {card.files.map((path) => (
                    <li key={path}>
                      <button
                        type="button"
                        onClick={() => onOpen(path)}
                        onMouseEnter={() => setPointed([path])}
                        onMouseLeave={() => setPointed(null)}
                        onFocus={() => setPointed([path])}
                        onBlur={() => setPointed(null)}
                        title={path}
                        aria-label={`Map ${path}`}
                        aria-current={path === selected ? 'true' : undefined}
                        className={`flex w-full cursor-pointer items-center gap-2 px-3 text-left transition-colors ${
                          focus?.has(path)
                            ? 'bg-accent font-medium text-accent-ink'
                            : 'text-ink hover:bg-ink/8'
                        } ${near && !near.has(path) ? 'opacity-40' : ''}`}
                        style={{ height: ROW_HEIGHT }}
                      >
                        <span className={focus?.has(path) ? '' : 'text-(--tint)'}>
                          <RoleIcon role={graph.files.get(path)?.role ?? 'library'} />
                        </span>
                        <span className="truncate">{path.split('/').pop()}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>

      <Legend view={view} selected={focus !== null} />
      <div
        onPointerDown={(event) => event.stopPropagation()}
        className="absolute right-3 bottom-3 flex cursor-default items-center rounded-lg border border-line-strong bg-panel p-0.5 text-ink-muted shadow-[0_4px_14px_-6px_rgb(7_23_27/0.3)]"
      >
        <Control label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>
          <Minus className="size-3.5" aria-hidden="true" />
        </Control>
        <span className="w-10 text-center text-[12px] tabular-nums">{Math.round(camera.zoom * 100)}%</span>
        <Control label="Zoom in" onClick={() => zoomBy(1.25)}>
          <Plus className="size-3.5" aria-hidden="true" />
        </Control>
        <button
          type="button"
          onClick={() => {
            touched.current = false
            fitTo(cards, collapsed)
          }}
          title="Fit the whole map in view"
          className="h-7 rounded-md px-2 text-[12px] font-medium transition-colors hover:bg-raised hover:text-ink"
        >
          Fit
        </button>
        <Control label="Reset the layout" onClick={reset} disabled={!rearranged}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
        </Control>
        {onFull && (
          <button
            type="button"
            onClick={onFull}
            className="ml-0.5 flex h-7 items-center gap-1.5 rounded-md bg-ink px-2.5 text-[12px] font-medium text-canvas transition-colors hover:bg-ink/88"
          >
            {full ? (
              <Minimize className="size-3.5" aria-hidden="true" />
            ) : (
              <Maximize className="size-3.5" aria-hidden="true" />
            )}
            {full ? 'Exit full screen' : 'Full screen'}
          </button>
        )}
      </div>
    </div>
  )
}

// Map ke kone ka ek chhota icon button (zoom, fit, reset).
function Control({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid size-7 place-items-center rounded-md transition-colors enabled:hover:bg-raised enabled:hover:text-ink disabled:opacity-35"
    >
      {children}
    </button>
  )
}

// Map ka legend: kaunse rang ki line ka kya matlab hai. View ke hisaab se badalta hai.
function Legend({ view, selected }: { view: 'dependencies' | 'impact'; selected: boolean }) {
  const lines = !selected
    ? [{ color: QUIET, label: 'Imports, left to right' }]
    : view === 'impact'
      ? [
          { color: IMPORTS, label: 'Direct' },
          { color: QUIET, label: 'Further along' },
        ]
      : [
          { color: IMPORTED_BY, label: 'Imported by' },
          { color: IMPORTS, label: 'Imports' },
        ]
  return (
    <ul
      aria-label="Legend"
      className={`${selected ? '' : 'max-@xl:hidden'} pointer-events-none absolute top-3 left-3 flex h-8 items-center gap-4 rounded-lg border border-line-strong bg-panel px-3 text-[12px] text-ink-muted @xl:top-auto @xl:bottom-3`}
    >
      {lines.map((line) => (
        <li key={line.label} className="flex items-center gap-2 whitespace-nowrap">
          <svg viewBox="0 0 18 8" className="w-[18px]" aria-hidden="true">
            <path d="M0 4H12" strokeWidth="1.75" stroke={line.color} />
            <path d="M11 0.8 18 4 11 7.2Z" fill={line.color} />
          </svg>
          {line.label}
        </li>
      ))}
    </ul>
  )
}
