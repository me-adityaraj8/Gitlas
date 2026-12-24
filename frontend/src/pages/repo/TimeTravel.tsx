/**
 * Time travel: drag through past versions of a repository and watch it grow. Each main
 * folder is an island and each dot on it a file; lib/timeline.ts decides where they go.
 *
 * Reading old versions means downloading them from GitHub, so it starts only when asked.
 */
import { Check, CircleDashed, Hourglass, Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { NotReady } from '../../components/NotReady'
import {
  Button,
  EmptyState,
  ErrorNotice,
  Folded,
  Notice,
  PageHeader,
  PageLoader,
  PathLabel,
  SectionTitle,
  Spinner,
} from '../../components/ui'
import { shortFolder } from '../../lib/areas'
import { formatNumber } from '../../lib/format'
import { buildGraph, mostImported } from '../../lib/graph'
import { useGraph, useMoments, useRecordTimeline, useTimeline } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { repoPath } from '../../lib/repoPages'
import { changesBetween, chartIslands, coast, lanesAt, linkCount } from '../../lib/timeline'
import type { Chart, Island, Stop } from '../../lib/timeline'
import type { GraphFile, Moment, RepositoryDetail } from '../../lib/types'

const PLAY_MS = 1600 // at each stop while playing
const DOT = 0.95 // width of a file, in the chart's units
const NAMED_ON_PHONES = 3 // islands; more names than this overlap on a small screen

// "2024-11-13T..." ko "13 Nov 2024" jaisa likhta hai.
function day(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

// "1 file" ya "5 files": ginti ke saath sahi shabd.
function count(value: number, one: string, many = `${one}s`): string {
  return `${formatNumber(value)} ${value === 1 ? one : many}`
}

// ---------------------------------------------------------------- the chart

// Island ka kinaara: gol, par thoda tedha-medha, taaki zameen lage na ki button. Naam se banta hai,
// isliye har island ki shakal alag hai aur hamesha wahi rehti hai. Kinaara sirf bahar ko nikalta
// hai, taaki koi file paani mein na gire.
function shoreline(name: string): string {
  const seed = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0)
  const points = Array.from({ length: 72 }, (_, step) => {
    const angle = (step / 72) * Math.PI * 2
    const bulge = 1.05 + 0.03 * Math.sin(3 * angle + seed) + 0.02 * Math.sin(7 * angle + seed * 2)
    return `${(bulge * Math.cos(angle)).toFixed(3)} ${(bulge * Math.sin(angle)).toFixed(3)}`
  })
  return `M${points.join('L')}Z`
}

// Bahut saare dots ek hi path mein: har dot zero lambai ki line hai jiske sire gol hain. 3000 alag
// circles banane se slider atakta, ek path se nahi.
function dots(spots: { x: number; y: number }[]): string {
  return spots.map((spot) => `M${spot.x.toFixed(2)} ${spot.y.toFixed(2)}h0`).join('')
}

// Ek stop pe ek island: us waqt tak ki files jitni zameen. Nayi files accent rang mein, hataayi
// gayi files ki jagah halke nishaan. Saari files chali gayi hon toh island doob jaata hai aur sirf
// uski roop-rekha bachti hai.
function IslandShape({ island, index, present, before }: {
  island: Island
  index: number
  present: Set<string>
  before: Set<string> | null
}) {
  const known = island.spots.filter((spot) => spot.first <= index)
  const here = known.filter((spot) => present.has(spot.path))
  const fresh = before ? here.filter((spot) => !before.has(spot.path)) : []
  const settled = before ? here.filter((spot) => before.has(spot.path)) : here
  const gone = known.filter((spot) => !present.has(spot.path))
  const shore = useMemo(() => shoreline(island.name), [island.name])
  const size = coast(known.length)
  const sunk = here.length === 0
  const grow = 'transition-transform duration-700 ease-out motion-reduce:transition-none'

  return (
    <g transform={`translate(${island.x} ${island.y})`} opacity={size === 0 ? 0 : 1}>
      <path d={shore} className={grow} style={{ transform: `scale(${size === 0 ? 0 : size + 0.9})` }} fill="var(--sea-line)" />
      <path
        d={shore}
        className={grow}
        style={{ transform: `scale(${size})` }}
        fill={sunk ? 'var(--sea)' : `color-mix(in srgb, ${island.color} 20%, var(--color-panel))`}
        stroke={sunk ? 'var(--color-ink-faint)' : island.color}
        strokeWidth={1.25}
        strokeDasharray={sunk ? '3 4' : undefined}
        vectorEffect="non-scaling-stroke"
      />
      <g fill="none" strokeLinecap="round">
        <path d={dots(gone)} stroke="var(--color-ink-faint)" strokeWidth={DOT * 0.32} />
        <path d={dots(settled)} stroke={island.color} strokeWidth={DOT} />
        <path d={dots(fresh)} stroke="var(--color-accent)" strokeWidth={DOT * 1.3} />
      </g>
    </g>
  )
}

// Naam ko island ke beech mein rakhne ke liye kitna khiskana hai (apni chaudai ka %). Chart ke
// kinaaron ke paas kam ya zyada, warna lamba naam kat jaata.
function nameShift(left: number): number {
  if (left < 10) return left * 5
  return left > 90 ? 100 - (100 - left) * 5 : 50
}

// Poora chart ek stop pe: paani, islands ke beech ke raaste (imports) aur islands. Screen reader ke
// liye chhupa hai: neeche ki lists wahi sab shabdon mein batati hain.
function IslandChart({ chart, stops, index }: { chart: Chart; stops: Stop[]; index: number }) {
  const present = useMemo(() => new Set(stops[index].files.map((file) => file.path)), [stops, index])
  const before = useMemo(
    () => (index > 0 ? new Set(stops[index - 1].files.map((file) => file.path)) : null),
    [stops, index],
  )
  const lanes = useMemo(() => lanesAt(chart, stops[index]), [chart, stops, index])

  return (
    <div aria-hidden="true" className="overflow-hidden rounded-xl border border-line-strong bg-(--sea)">
      {/* No taller than this, so the slider stays on screen with the chart. */}
      <div
        className="relative mx-auto"
        style={{
          aspectRatio: `${chart.width} / ${chart.height}`,
          width: `min(100%, ${((chart.width / chart.height) * 56).toFixed(1)}vh)`,
        }}
      >
        <svg viewBox={`${chart.left} ${chart.top} ${chart.width} ${chart.height}`} className="absolute inset-0 size-full">
          {lanes.map((lane) => (
            <line
              key={`${lane.from.name} ${lane.to.name}`}
              x1={lane.from.x}
              y1={lane.from.y}
              x2={lane.to.x}
              y2={lane.to.y}
              stroke="var(--color-water)"
              strokeOpacity={0.55}
              strokeWidth={1 + Math.log2(lane.imports + 1) / 2}
              strokeDasharray="6 5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {chart.islands.map((island) => (
            <IslandShape key={island.name} island={island} index={index} present={present} before={before} />
          ))}
        </svg>
        {chart.islands.map((island, order) => {
          const known = island.spots.filter((spot) => spot.first <= index).length
          if (known === 0) return null // not on the chart yet
          const sunk = !island.spots.some((spot) => present.has(spot.path))
          const left = ((island.x - chart.left) / chart.width) * 100
          return (
            <span
              key={island.name}
              className={`absolute rounded bg-(--map-halo) px-1 font-mono text-[11.5px] leading-snug whitespace-nowrap transition-[top] duration-700 ease-out motion-reduce:transition-none ${
                order >= NAMED_ON_PHONES || sunk ? 'max-sm:hidden' : ''
              } ${sunk ? 'text-ink-faint' : ''}`}
              style={{
                left: `${left}%`,
                top: `${((island.y + coast(known) + 1.2 - chart.top) / chart.height) * 100}%`,
                transform: `translateX(-${nameShift(left)}%)`,
              }}
            >
              {shortFolder(island.name, 18)}
              {sunk && ', gone'}
            </span>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- the slider

// Slider, uske neeche har stop ka naam, aur Play button. Asli <input type="range"> hai, isliye
// arrow keys, touch aur screen reader apne aap chalte hain.
function Slider({ stops, index, onChange }: { stops: Stop[]; index: number; onChange: (index: number) => void }) {
  const [playing, setPlaying] = useState(false)
  const last = stops.length - 1

  // Play chalte waqt thodi der baad agla stop; aakhri pe pahunch ke khud ruk jaata hai.
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (index < last) onChange(index + 1)
      if (index >= last - 1) setPlaying(false)
    }, PLAY_MS)
    return () => clearTimeout(timer)
  }, [playing, index, last, onChange])

  // Play ya pause. Aakhri stop pe khade hokar Play dabao toh shuru se chalta hai.
  function toggle() {
    if (!playing && index === last) onChange(0)
    setPlaying(!playing)
  }

  return (
    <div className="mt-5 flex items-start gap-5">
      <Button onClick={toggle} className="w-24 shrink-0 justify-center">
        {playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
        {playing ? 'Pause' : 'Play'}
      </Button>
      <div className="min-w-0 flex-1 pt-2">
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={index}
          aria-label="Version"
          aria-valuetext={`${stops[index].label}, ${day(stops[index].date)}`}
          onChange={(event) => {
            setPlaying(false)
            onChange(Number(event.target.value))
          }}
          className="block h-4 w-full cursor-pointer accent-(--color-accent)"
        />
        <div className="relative mx-2 mt-1.5 h-10 max-sm:hidden" aria-hidden="true">
          {stops.map((stop, position) => (
            <span
              key={stop.label}
              className={`absolute flex flex-col text-[12px] leading-tight whitespace-nowrap ${
                position === index ? 'text-ink' : 'text-ink-faint'
              } ${position === 0 ? 'items-start' : position === last ? 'items-end' : 'items-center'}`}
              style={{
                left: `${(position / last) * 100}%`,
                transform: `translateX(${position === 0 ? '-8px' : position === last ? 'calc(-100% + 8px)' : '-50%'})`,
              }}
            >
              <span className={`max-w-24 truncate ${position === index ? 'font-medium' : ''}`}>{stop.label}</span>
              <span>{new Date(stop.date).getFullYear()}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- what changed

// Files ki list. Jo file aaj bhi hai woh Map pe khulti hai; jo ab nahi hai woh sirf naam hai.
function FileList({ repo, title, paths, today }: {
  repo: RepositoryDetail
  title: string
  paths: string[]
  today: Set<string>
}) {
  if (paths.length === 0) return null
  return (
    <section>
      <SectionTitle>
        {title} <span className="font-normal text-ink-faint">{formatNumber(paths.length)}</span>
      </SectionTitle>
      <Folded items={paths}>
        {(shown) => (
          <ul className="space-y-1 text-[13px]">
            {shown.map((path) => (
              <li key={path}>
                {today.has(path) ? (
                  <Link to={`${repoPath(repo.id, 'map')}?${new URLSearchParams({ path })}`} className="hover:underline">
                    <PathLabel path={path} />
                  </Link>
                ) : (
                  <PathLabel path={path} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Folded>
    </section>
  )
}

// Chune hue stop ka haal shabdon mein: kitni files, pichhle stop se kya naya, kya gaya, kya apni
// jagah se hata, aur us waqt sabse zyada kis file pe code tika tha.
function StopDetails({ repo, stops, index, today }: {
  repo: RepositoryDetail
  stops: Stop[]
  index: number
  today: Set<string>
}) {
  const stop = stops[index]
  const before = index > 0 ? stops[index - 1] : null
  const changes = useMemo(() => (before ? changesBetween(before, stop) : null), [before, stop])
  const leaders = useMemo(() => mostImported(buildGraph(stop.files), 5), [stop])
  const quiet = changes && changes.added.length + changes.removed.length + changes.moved.length === 0

  return (
    <div className="mt-6">
      <div aria-live="polite">
        <h2 className="text-xl">
          {stop.label} <span className="font-normal text-ink-muted">{day(stop.date)}</span>
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          {count(stop.files.length, 'code file')} with {count(linkCount(stop), 'import')} between them.{' '}
          {before && quiet && `No file came or went since ${before.label}.`}
          {before && changes && !quiet && (
            <>
              Since {before.label}: {formatNumber(changes.added.length)} new, {formatNumber(changes.removed.length)} gone,{' '}
              {formatNumber(changes.moved.length)} moved.
            </>
          )}
        </p>
      </div>
      <div className="mt-7 grid gap-x-10 gap-y-8 md:grid-cols-2">
        {leaders.length > 0 && (
          <section>
            <SectionTitle>Most depended on</SectionTitle>
            <ul className="space-y-1 text-[13px]">
              {leaders.map((file) => (
                <li key={file.path} className="flex items-baseline justify-between gap-4">
                  <PathLabel path={file.path} />
                  <span className="shrink-0 text-ink-faint">{count(file.count, 'file')}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {changes && (
          <>
            <FileList key={`new ${index}`} repo={repo} title="New" paths={changes.added} today={today} />
            <FileList key={`gone ${index}`} repo={repo} title="Gone" paths={changes.removed} today={today} />
            {changes.moved.length > 0 && (
              <section>
                <SectionTitle>
                  Moved <span className="font-normal text-ink-faint">{formatNumber(changes.moved.length)}</span>
                </SectionTitle>
                <Folded key={index} items={changes.moved}>
                  {(shown) => (
                    <ul className="space-y-1.5 text-[13px]">
                      {shown.map((move) => (
                        <li key={move.from}>
                          <PathLabel path={move.from} /> <span className="text-ink-faint">to</span>{' '}
                          <PathLabel path={move.to} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Folded>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// Saare graphs aa jaane ke baad: chart, slider aur neeche ka byora. Aaj se shuru hota hai, kyunki
// wahi map user pehchanta hai; wahan se peeche jaate hain.
function Voyage({ repo, stops }: { repo: RepositoryDetail; stops: Stop[] }) {
  const [index, setIndex] = useState(stops.length - 1)
  const chart = useMemo(() => chartIslands(stops), [stops])
  const today = useMemo(() => new Set(stops[stops.length - 1].files.map((file) => file.path)), [stops])
  return (
    <>
      <IslandChart chart={chart} stops={stops} index={index} />
      <p className="mt-2 flex flex-wrap gap-x-5 text-[12.5px] text-ink-faint">
        <span>Each island is a folder and each dot a file, oldest in the middle.</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-accent" /> New or moved here since the stop before
        </span>
        <span>Dashed lines are imports between folders.</span>
      </p>
      <Slider stops={stops} index={index} onChange={setIndex} />
      <StopDetails repo={repo} stops={stops} index={index} today={today} />
    </>
  )
}

// ---------------------------------------------------------------- before the chart

// Purane versions padhte waqt ki list: kaunsa ho gaya, kaunsa baaki hai.
function Progress({ moments }: { moments: Moment[] }) {
  const done = moments.filter((moment) => moment.status !== 'waiting').length
  return (
    <div className="max-w-md" role="status">
      <p className="flex items-center gap-2 text-sm">
        <Spinner /> Reading past versions from GitHub: {done} of {moments.length}
      </p>
      <ol className="mt-4">
        {moments.map((moment) => (
          <li key={moment.id} className="flex items-center gap-3 border-t border-line py-2 text-sm">
            {moment.status === 'waiting' ? (
              <CircleDashed className="size-4 text-ink-faint" aria-label="Waiting" />
            ) : (
              <Check className="size-4 text-ready" aria-label="Read" />
            )}
            <span className={moment.status === 'waiting' ? 'text-ink-muted' : ''}>{moment.label}</span>
            <span className="ml-auto text-[13px] text-ink-faint">{day(moment.date)}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

// Purane versions aur aaj ka graph jodkar stops banata hai. Kuch versions na padhe gaye hon toh
// baaki dikhata hai aur unhe dobara try karne ka button deta hai.
function Recorded({ repo, moments, today, retry }: {
  repo: RepositoryDetail
  moments: Moment[]
  today: GraphFile[]
  retry: { mutate: () => void; isPending: boolean }
}) {
  const ready = useMemo(() => moments.filter((moment) => moment.status === 'ready'), [moments])
  const { graphs, isPending } = useMoments(repo.id, ready.map((moment) => moment.id))
  const now = repo.indexed_at ?? repo.created_at
  const stops = useMemo<Stop[]>(() => {
    const past = ready.map((moment, index) => ({ label: moment.label, date: moment.date, files: graphs[index] }))
    return [...past.filter((stop) => stop.files.length > 0), { label: 'Today', date: now, files: today }]
  }, [ready, graphs, now, today])
  const missing = moments.length - ready.length

  if (isPending) return <PageLoader label="Drawing the chart" />
  return (
    <>
      {missing > 0 && (
        <Notice
          className="mb-5"
          action={
            <Button onClick={() => retry.mutate()} disabled={retry.isPending}>
              Try again
            </Button>
          }
        >
          {count(missing, 'version')} couldn&apos;t be read, so {missing === 1 ? 'it is' : 'they are'} left out.
        </Notice>
      )}
      {repo.warning && (
        <p className="mb-5 max-w-prose text-sm text-ink-muted">
          This repository is indexed in part, so some files that seem to come or go may only be ones that were left
          out.
        </p>
      )}
      {stops.length > 1 ? (
        <Voyage repo={repo} stops={stops} />
      ) : (
        <p className="max-w-prose text-sm">
          None of the past versions had Python, JavaScript or TypeScript code, so there is nothing to compare with
          today.
        </p>
      )}
    </>
  )
}

// Index ho chuke repo ka Time travel page. Pehli baar button dikhata hai (GitHub se download hota
// hai, isliye khud shuru nahi hota), phir progress, phir chart.
function TimeTravelReady({ repo }: { repo: RepositoryDetail }) {
  const graph = useGraph(repo.id, repo.commit_sha)
  const timeline = useTimeline(repo.id)
  const record = useRecordTimeline(repo.id)
  const error = graph.error ?? timeline.error
  const moments = timeline.data?.moments ?? []

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader title="Time travel">Go back through past versions of {repo.name} and watch it grow.</PageHeader>
      <div className="mt-6">
        {error ? (
          <ErrorNotice error={error} onRetry={() => void (graph.error ? graph.refetch() : timeline.refetch())} />
        ) : !graph.data || !timeline.data ? (
          <PageLoader label="Loading" />
        ) : graph.data.files.length === 0 ? (
          <EmptyState title="Nothing to chart">
            Time travel follows Python, JavaScript and TypeScript files, and this repository has none.
          </EmptyState>
        ) : timeline.data.running ? (
          <Progress moments={moments} />
        ) : moments.length > 0 ? (
          <Recorded repo={repo} moments={moments} today={graph.data.files} retry={record} />
        ) : record.isSuccess ? (
          <p className="max-w-prose text-sm">
            {repo.full_name} is too young to have a past worth charting. Come back when it has a few releases or a few
            weeks of commits.
          </p>
        ) : (
          <EmptyState
            icon={<Hourglass className="size-6" />}
            title="See how it got here"
            action={
              <Button variant="primary" onClick={() => record.mutate()} disabled={record.isPending}>
                {record.isPending && <Spinner />}
                {record.isPending ? 'Choosing versions' : 'Read its past'}
              </Button>
            }
          >
            Gitlas picks up to seven past versions of {repo.full_name}, spread over its life, and reads which files each
            one had. It usually takes under a minute, longer for a very large repository, and only has to be done once.
          </EmptyState>
        )}
        {record.isError && (
          <p role="status" className="mt-4 max-w-prose text-sm text-ink-muted">
            GitHub is busy right now, so nothing was started. Try again in a few minutes. Meanwhile,{' '}
            <a href={`${repo.html_url}/releases`} target="_blank" rel="noreferrer noopener" className="underline">
              its releases are on GitHub
            </a>
            , and today&apos;s files are on the{' '}
            <Link to={repoPath(repo.id, 'map')} className="underline">
              Map
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  )
}

// Time travel tab ka entry: repo ready ho toh page, warna NotReady (progress ya error).
export function TimeTravel() {
  const repo = useRepo()
  return repo.status === 'ready' ? <TimeTravelReady repo={repo} /> : <NotReady repo={repo} />
}
