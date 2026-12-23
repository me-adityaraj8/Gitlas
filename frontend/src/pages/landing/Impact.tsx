/**
 * "What could change if I edit this file?", drawn like the range rings on a chart: the
 * edited file in the middle, and each file that depends on it on the ring for its number
 * of steps. The steps come from impactOf, as on the Map page.
 */
import { ArrowUpRight } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'

import { impactOf } from '../../lib/graph'
import type { Reach } from '../../lib/graph'
import { useSeen } from '../../lib/useSeen'
import { AREAS, FLASK, PLACES, shortName } from './flask'
import { Heading } from './Section'

const CHOICES = ['src/flask/globals.py', 'examples/tutorial/flaskr/db.py', 'src/flask/views.py']

const RINGS = [0, 116, 214, 300] // how far from the middle each step is
const EDGE = 448 // from the middle to the side, with room for the names
const GAP = 9 // degrees kept free at the top, where the rings are labelled

type Dot = Reach & { angle: number; last: boolean }

const colorOf = (path: string) => AREAS.areaOf(path).color

// Angle (upar se ghadi ki disha mein, degrees mein) aur beech se doori ko x, y mein badalta hai.
function onRing(angle: number, distance: number): string {
  const turn = (angle * Math.PI) / 180
  return `${(Math.sin(turn) * distance).toFixed(1)} ${(-Math.cos(turn) * distance).toFixed(1)}`
}

// Har file ko ring pe jagah deta hai. Ek file ke zariye jitni files tak asar jaata hai, use utna hi
// bada hissa (slice) milta hai aur woh files usi hisse mein rehti hain. Isliye lines kabhi ek
// doosre ko nahi kaatti.
function placeOnRings(reached: Reach[]): Map<string, Dot> {
  const next = new Map<string | null, Reach[]>()
  for (const item of reached) next.set(item.via, [...(next.get(item.via) ?? []), item])

  // Is file ko kitni jagah chahiye. Chain ki aakhri file ka naam likha jaata hai, aur chhoti ring pe
  // utne hi naam ke liye bada angle lagta hai, isliye 1 / radius. Baaki files apni aage wali
  // files jitni jagah leti hain.
  const width = (item: Reach): number =>
    next.get(item.path)?.reduce((sum, child) => sum + width(child), 0) ?? 1 / RINGS[item.depth]

  const dots = new Map<string, Dot>()
  // `from` se `to` degree tak ki jagah in files mein baantta hai, phir har file ke aage wali files
  // ko usi ki jagah mein.
  function share(items: Reach[], from: number, to: number) {
    const total = items.reduce((sum, item) => sum + width(item), 0)
    let start = from
    for (const item of items) {
      const end = start + ((to - from) * width(item)) / total
      dots.set(item.path, { ...item, angle: (start + end) / 2, last: !next.has(item.path) })
      share(next.get(item.path) ?? [], start, end)
      start = end
    }
  }
  share(next.get(null) ?? [], GAP, 360 - GAP)
  return dots
}

// Pichhle kadam wali file se is file tak ki line: thoda bahar, phir gol ghoom ke, phir bahar. Pehle
// ring ki line beech se seedhi aati hai.
function lineTo(dot: Dot, from: Dot | undefined): string {
  if (!from) return `M0 0L${onRing(dot.angle, RINGS[1])}`
  const bend = RINGS[from.depth] + 34
  const sweep = dot.angle > from.angle ? 1 : 0
  const large = Math.abs(dot.angle - from.angle) > 180 ? 1 : 0
  return (
    `M${onRing(from.angle, RINGS[from.depth])}L${onRing(from.angle, bend)}` +
    `A${bend} ${bend} 0 ${large} ${sweep} ${onRing(dot.angle, bend)}L${onRing(dot.angle, RINGS[dot.depth])}`
  )
}

// File ka naam ring ke bahar ki taraf likha hota hai. Left side pe ulta padhna na pade, isliye wahan
// use palat dete hain. Jis file se aage aur lines nikalti hain, uska naam ring ke andar seedha likhte
// hain, warna woh apni hi lines pe chadh jaata.
function RingName({ dot, strong }: { dot: Dot; strong: boolean }) {
  const right = dot.angle < 180
  const x = RINGS[dot.depth] + 10
  if (!dot.last) {
    const below = dot.angle > 90 && dot.angle < 270
    return (
      <text
        transform={`translate(${onRing(dot.angle, RINGS[dot.depth])})`}
        x={right ? -6 : 6}
        y={below ? 21 : -13}
        textAnchor={right ? 'end' : 'start'}
        className="ring-name max-md:hidden fill-ink font-semibold"
      >
        {shortName(dot.path)}
      </text>
    )
  }
  return (
    <text
      transform={`rotate(${dot.angle + (right ? -90 : 90)})`}
      x={right ? x : -x}
      dy="0.34em"
      textAnchor={right ? 'start' : 'end'}
      className={`ring-name max-md:hidden ${strong ? 'fill-ink font-semibold' : ''}`}
    >
      {shortName(dot.path)}
    </text>
  )
}

// Poora chitra. Kisi file pe pointer le jao toh sirf uska raasta (beech wali file tak) saaf dikhta
// hai, baaki halka ho jaata hai: isi se pata chalta hai asar us tak kaise pahunchta hai. Rings beech
// se bahar ki taraf ek ek karke banti hain, jaise asar failta hai.
function RangeRings({
  path,
  dots,
  pointed,
  onPoint,
}: {
  path: string
  dots: Map<string, Dot>
  pointed: string | null
  onPoint: (path: string | null) => void
}) {
  const picture = useRef<SVGSVGElement>(null)
  const animationPlayState = useSeen(picture) ? 'running' : 'paused'
  const chain = new Set<string>()
  for (let file = pointed; file; file = dots.get(file)?.via ?? null) chain.add(file)
  const faded = (file: string) => (chain.size > 0 && !chain.has(file) ? 0.16 : 1)
  // Badi chain wali file (jaise flask/__init__.py) ka naam hamesha dikhta hai, chahe woh beech mein ho.
  const hub = (file: string) => [...dots.values()].filter((dot) => dot.via === file).length >= 8

  return (
    <svg
      ref={picture}
      viewBox={`${-EDGE} ${-EDGE} ${EDGE * 2} ${EDGE * 2}`}
      role="img"
      aria-label={`${dots.size} files depend on ${path}, on rings one to ${Math.max(...[...dots.values()].map((dot) => dot.depth))} steps away`}
      onPointerLeave={() => onPoint(null)}
      className="block w-full max-md:scale-[1.38]"
    >
      {RINGS.slice(1).map((radius, index) => (
        <g key={radius}>
          <circle r={radius} className="ring" />
          <text y={-radius} dy="0.34em" textAnchor="middle" className="ring-step">
            {index + 1}
          </text>
        </g>
      ))}
      <g key={path}>
        {[...dots.values()].map((dot) => (
          <path
            key={dot.path}
            d={lineTo(dot, dots.get(dot.via ?? ''))}
            pathLength={1}
            className="map-route"
            opacity={faded(dot.path)}
            style={{
              stroke: dot.via ? colorOf(dot.via) : 'var(--color-accent)',
              animationDelay: `${(dot.depth - 1) * 500}ms`,
              animationPlayState,
            }}
          />
        ))}
        {[...dots.values()].map((dot) => (
          <g
            key={dot.path}
            opacity={faded(dot.path)}
            onPointerEnter={() => onPoint(dot.path)}
            className="ring-dot"
            style={{ animationDelay: `${dot.depth * 500 - 150}ms`, animationPlayState }}
          >
            {/* A larger, invisible circle: the dots alone are hard to point at. */}
            <circle r="13" fill="transparent" transform={`translate(${onRing(dot.angle, RINGS[dot.depth])})`} />
            <circle
              r="4.5"
              transform={`translate(${onRing(dot.angle, RINGS[dot.depth])})`}
              className="ring-file"
              style={{ fill: colorOf(dot.path) }}
            />
            {(dot.last || chain.has(dot.path) || hub(dot.path)) && (
              <RingName dot={dot} strong={chain.has(dot.path)} />
            )}
          </g>
        ))}
      </g>
      <circle r="9" className="fill-accent stroke-ink" strokeWidth="2" />
      <text y="30" textAnchor="middle" className="ring-name fill-ink font-semibold max-md:hidden">
        {shortName(path)}
      </text>
    </svg>
  )
}

// "1 file", "74 files".
function files(count: number): string {
  return `${count} ${count === 1 ? 'file' : 'files'}`
}

// Poora hissa: left mein teen files mein se ek chuno aur ginti padho, right mein rings. Teeno isliye
// chuni gayi hain ki fark dikhe: ek badlaav wahin ruk jaata hai, doosra lagbhag har jagah pahunchta hai.
export function Impact({ onOpen }: { onOpen: (path: string) => void }) {
  const [path, setPath] = useState(CHOICES[0])
  const [pointed, setPointed] = useState<string | null>(null)
  const dots = useMemo(() => placeOnRings(impactOf(FLASK, path)), [path])

  const all = [...dots.values()]
  const direct = all.filter((dot) => dot.depth === 1).length
  const tests = all.filter((dot) => FLASK.files.get(dot.path)?.role === 'tests').length
  const under = pointed ? dots.get(pointed) : undefined

  return (
    <div className="grid items-center gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
      <div>
        <Heading title="See how far an edit reaches.">
          Gitlas follows imports backwards from the file you change. Every ring is one step
          further from it.
        </Heading>
        <div role="radiogroup" aria-label="File to edit" className="mt-8 border-b border-line-strong">
          {CHOICES.map((choice) => (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={choice === path}
              onClick={() => {
                setPath(choice)
                setPointed(null)
              }}
              className={`flex w-full items-center gap-3 border-t border-line-strong py-3.5 text-left transition-colors ${
                choice === path ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span
                className={`size-3 shrink-0 rounded-full border-2 ${choice === path ? 'border-accent bg-accent' : 'border-line-strong'}`}
                aria-hidden="true"
              />
              <span className="font-mono text-[14px]">{shortName(choice)}</span>
              <span className="ml-auto text-[14px] tabular-nums">{files(impactOf(FLASK, choice).length)}</span>
            </button>
          ))}
        </div>
        <p className="mt-6 text-[16px] leading-relaxed" aria-live="polite">
          Of Flask’s other {PLACES.length - 1} Python files, {all.length} could notice a change
          here: {direct} import it directly
          {all.length > direct && `, ${all.length - direct} more through those`}.{' '}
          {tests > 0 && `${tests} ${tests === 1 ? 'is a test' : 'are tests'} worth running again.`}
        </p>
        <button
          type="button"
          onClick={() => onOpen(path)}
          className="mt-5 inline-flex items-center gap-1.5 rounded text-[15px] font-medium underline decoration-line-strong underline-offset-4 hover:decoration-ink"
        >
          Read the whole list on the map
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </button>
        <p className="mt-8 max-w-[26rem] text-[14px] text-ink-muted">
          Imports tell you where to look. They can’t tell you that something will fail.
        </p>
      </div>
      <figure className="min-w-0">
        <div className="max-md:overflow-hidden">
          <RangeRings path={path} dots={dots} pointed={pointed} onPoint={setPointed} />
        </div>
        <figcaption className="mt-4 min-h-12 text-center text-[13.5px] text-ink-muted max-md:hidden">
          {under ? (
            <>
              <span className="font-mono text-ink">{under.path}</span>
              {under.via ? (
                <>
                  {' '}
                  is {under.depth} steps away, through <span className="font-mono text-ink">{under.via}</span>
                </>
              ) : (
                ' imports it directly'
              )}
            </>
          ) : (
            'Point at a file to see how the change gets there.'
          )}
        </figcaption>
      </figure>
    </div>
  )
}
