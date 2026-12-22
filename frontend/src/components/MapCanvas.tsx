/**
 * Draws a dependency map: folder cards on dotted paper, joined by a curve for
 * every import. lib/mapLayout.ts decides what goes where.
 */
import { Folder } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { FileGraph } from '../lib/graph'
import { CARD_WIDTH, HEAD_HEIGHT, ROW_HEIGHT, drawMap } from '../lib/mapLayout'
import type { MapPlan } from '../lib/mapLayout'
import { ROLE_COLORS } from '../lib/styles'

const MIN_FIT = 0.75

// Dependency map ka canvas: SVG mein lines aur unke upar HTML ke cards, taaki har file ek asli
// button rahe (keyboard aur screen reader ke liye). Chuni file aur uski lines gold mein chamakti
// hain. Chhoti jagah mein scroll hota hai.
export function MapCanvas({
  plan,
  graph,
  selected,
  onOpen,
  zoom = 1,
  className = '',
}: {
  plan: MapPlan
  graph: FileGraph
  selected: string | null
  onOpen: (path: string) => void
  zoom?: number
  className?: string
}) {
  const drawing = useMemo(() => drawMap(plan), [plan])
  const box = useRef<HTMLDivElement>(null)
  const [boxWidth, setBoxWidth] = useState(Infinity)

  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  // Shrink a wide map to fit, but only while its labels stay readable; past that it scrolls.
  const fit = Math.min(1, Math.max(MIN_FIT, boxWidth / drawing.width))

  return (
    <div ref={box} className={`dot-grid flex overflow-auto ${className}`}>
      <div
        className="relative m-auto shrink-0"
        style={{ width: drawing.width, height: drawing.height, zoom: fit * zoom }}
      >
        <svg width={drawing.width} height={drawing.height} className="absolute inset-0" aria-hidden="true">
          {drawing.curves.map((curve) => {
            const lit = selected !== null && (curve.from === selected || curve.to === selected)
            return (
              <path
                key={curve.key}
                d={curve.d}
                fill="none"
                strokeWidth={lit ? 2 : 1.5}
                className={lit ? 'stroke-highlight' : 'stroke-highlight/30'}
              />
            )
          })}
        </svg>
        {drawing.cards.map((card) => (
          <div
            key={card.key}
            className={`absolute rounded-lg border bg-slate font-mono text-[12px] ${
              selected && card.files.includes(selected) ? 'border-highlight' : 'border-hairline-strong'
            }`}
            style={{ left: card.x, top: card.y, width: CARD_WIDTH, height: card.height }}
          >
            <div
              className="flex items-center gap-2 border-b border-hairline px-3 font-semibold"
              style={{ height: HEAD_HEIGHT }}
            >
              <Folder className="size-3.5 shrink-0 text-mist-faint" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate" title={card.folder}>
                {card.folder}
              </span>
              <span className="font-normal text-mist-faint">{card.files.length}</span>
            </div>
            <ul className="py-[5px]">
              {card.files.map((path) => (
                <li key={path}>
                  <button
                    type="button"
                    onClick={() => onOpen(path)}
                    title={path}
                    aria-label={`Map ${path}`}
                    aria-current={path === selected ? 'true' : undefined}
                    className={`flex w-full items-center gap-2 px-3 text-left transition-colors ${
                      path === selected
                        ? 'bg-highlight/15 text-highlight'
                        : 'text-mist-muted hover:bg-slate-raised hover:text-mist'
                    }`}
                    style={{ height: ROW_HEIGHT }}
                  >
                    <span
                      className={`size-1.5 shrink-0 rounded-full ${ROLE_COLORS[graph.files.get(path)?.role ?? 'library']}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{path.split('/').pop()}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}
