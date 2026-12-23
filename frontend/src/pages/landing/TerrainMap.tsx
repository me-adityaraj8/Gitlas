/**
 * Flask as a relief map: a picture of the land, and over it the files, their names and
 * the imports between them. Every file is a hill, and the more files import it, the
 * higher it stands. scripts/terrain draws the picture.
 */
import { useMemo } from 'react'
import type { MouseEvent } from 'react'

import darkMap from '../../assets/terrain-dark.webp'
import darkMapSmall from '../../assets/terrain-dark-small.webp'
import lightMap from '../../assets/terrain-light.webp'
import lightMapSmall from '../../assets/terrain-light-small.webp'
import { useTheme } from '../../lib/theme'
import { FLASK, FOLDERS, PLACES, placeOf, shortName } from './flask'
import type { Place } from './flask'

const WIDTH = 1600
const HEIGHT = 900
const REACH = 40 // how close the pointer has to be to a file, in map units

const PICTURES = {
  dark: { src: darkMap, srcSet: `${darkMapSmall} 1600w, ${darkMap} 3200w` },
  light: { src: lightMap, srcSet: `${lightMapSmall} 1600w, ${lightMap} 3200w` },
}

// Do files ke beech ka rasta, jahaaz ke raaste jaisa halka sa muda hua. Seedhi lines ek doosre ke
// upar chadh jaatin, mudi hui alag-alag dikhti hain.
function route(from: Place, to: Place): string {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  const bend = Math.min(70, length * 0.16) / length
  const x = (from.x + to.x) / 2 - dy * bend
  const y = (from.y + to.y) / 2 + dx * bend
  return `M${from.x} ${from.y}Q${x.toFixed(1)} ${y.toFixed(1)} ${to.x} ${to.y}`
}

const EVERY_ROUTE = PLACES.flatMap((file) => file.imports.map((to) => route(file, placeOf(to)))).join('')

type Route = { key: string; d: string; kind: 'imports' | 'importedBy' }

// Chuni file ke raaste: pehle jo files ise import karti hain, phir jinhe yeh import karti hai.
function routesOf(path: string): Route[] {
  const importers = FLASK.importedBy.get(path) ?? []
  return [
    ...importers.map((from): Route => ({ key: `<${from}`, d: route(placeOf(from), placeOf(path)), kind: 'importedBy' })),
    ...placeOf(path).imports.map((to): Route => ({ key: `>${to}`, d: route(placeOf(path), placeOf(to)), kind: 'imports' })),
  ]
}

// Pointer ke sabse paas wali file, agar koi kaafi paas ho. Nishaan bahut chhote hain, seedha unpe
// pointer laana mushkil hota.
function fileUnder(event: MouseEvent<SVGSVGElement>): string | null {
  const screen = event.currentTarget.getScreenCTM()
  if (!screen) return null
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(screen.inverse())
  let best: string | null = null
  let nearest = REACH
  for (const place of PLACES) {
    const distance = Math.hypot(place.x - point.x, place.y - point.y)
    if (distance < nearest) [best, nearest] = [place.path, distance]
  }
  return best
}

const NAME_AT = {
  right: { dx: 9, dy: 4, anchor: 'start' },
  left: { dx: -9, dy: 4, anchor: 'end' },
  above: { dx: 0, dy: -11, anchor: 'middle' },
  below: { dx: 0, dy: 19, anchor: 'middle' },
} as const

// File ka naam, nishaan ke us taraf jahan jagah khaali hai. Kinaare ke paas wali files ka naam left
// mein aata hai, warna map ke bahar chala jaata.
function FileName({ place, active }: { place: Place; active: boolean }) {
  const { dx, dy, anchor } = NAME_AT[place.name ?? (place.x > 1440 ? 'left' : 'right')]
  const big = (FLASK.importedBy.get(place.path)?.length ?? 0) >= 8
  return (
    <text
      x={place.x + dx}
      y={place.y + dy}
      textAnchor={anchor}
      className={`map-name ${active ? 'map-name-active' : big ? '' : 'max-lg:hidden'}`}
    >
      {shortName(place.path)}
    </text>
  )
}

// Poora map: picture, saare raaste halke se, chuni file ke raaste rang mein, har file ka nishaan, aur
// naam. `onPoint` batata hai pointer kis file pe hai, `onOpen` click pe chalta hai.
export function TerrainMap({
  active,
  onPoint,
  onOpen,
  label,
  className = '',
}: {
  active: string
  onPoint: (path: string | null) => void
  onOpen: (path: string) => void
  /** What the map shows, for screen readers. */
  label: string
  className?: string
}) {
  const theme = useTheme()
  const routes = useMemo(() => routesOf(active), [active])

  return (
    <div className={`overflow-hidden ${className}`}>
      <img
        {...PICTURES[theme]}
        sizes="(max-width: 767px) 800px, 110vw"
        alt=""
        fetchPriority="high"
        className="absolute inset-0 size-full object-cover object-right"
      />
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMaxYMid slice"
        role="img"
        aria-label={label}
        className="absolute inset-0 size-full"
        onPointerMove={(event) => {
          const path = fileUnder(event)
          event.currentTarget.style.cursor = path ? 'pointer' : ''
          onPoint(path)
        }}
        onPointerLeave={() => onPoint(null)}
        onClick={(event) => {
          const path = fileUnder(event)
          if (path) onOpen(path)
        }}
      >
        <path d={EVERY_ROUTE} className="map-routes" />
        <g key={active}>
          {routes.map((item, index) => (
            <path
              key={item.key}
              d={item.d}
              pathLength={1}
              className={`map-route map-route-${item.kind}`}
              style={{ animationDelay: `${(item.kind === 'imports' ? 420 : 0) + (index % 24) * 14}ms` }}
            />
          ))}
        </g>
        {PLACES.map((place) => (
          <circle
            key={place.path}
            cx={place.x}
            cy={place.y}
            r={place.path === active ? 5.5 : place.name ? 3.2 : 2.2}
            className={`map-file ${place.path === active ? 'map-file-active' : ''}`}
          />
        ))}
        {FOLDERS.map((item) => (
          <text
            key={item.folder}
            x={item.x}
            y={item.y}
            textAnchor={item.anchor}
            className={`map-folder max-lg:hidden ${item.folder === 'src/flask' ? 'map-folder-big' : ''}`}
          >
            {item.folder}
          </text>
        ))}
        {PLACES.filter((place) => place.name || place.path === active).map((place) => (
          <FileName key={place.path} place={place} active={place.path === active} />
        ))}
      </svg>
    </div>
  )
}
