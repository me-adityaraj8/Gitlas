/**
 * The dependency map, as a workspace: files on the left, the drawing in the
 * middle, and the chosen file's details on the right. "Dependencies" shows what
 * a file imports and what imports it; "Impact" follows the chain to every file a
 * change could reach. The whole graph arrives in one request, so moving between
 * files needs no more.
 */
import {
  ExternalLink,
  FolderTree,
  GitBranch,
  MessageSquareText,
  Minus,
  Plus,
  Waypoints,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { MapCanvas } from '../../components/MapCanvas'
import { NotReady } from '../../components/NotReady'
import {
  ButtonLink,
  EmptyState,
  ErrorNotice,
  PageLoader,
  PathLabel,
  SectionTitle,
} from '../../components/ui'
import { formatNumber, githubLines } from '../../lib/format'
import { ROLES, buildGraph, dependenciesOf, impactOf, mostImported } from '../../lib/graph'
import type { FileGraph, Reach } from '../../lib/graph'
import { planDependencies, planImpact, planOverview } from '../../lib/mapLayout'
import { matchesQuery } from '../../lib/match'
import { useGraph } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink, repoPath } from '../../lib/repoPages'
import { ROLE_COLORS, buttonClass, inputClass } from '../../lib/styles'
import type { RepositoryDetail } from '../../lib/types'

type View = 'dependencies' | 'impact'

const PER_GROUP = 200 // more than this in one group: filter to find the rest

// Ek file ka button: map pe kisi bhi file pe click karke usi ko chun lete ho. Saari lists (explorer,
// imports, impact) yahi button use karti hain.
function FileButton({
  path,
  onOpen,
  active = false,
  className = '',
}: {
  path: string
  onOpen: (path: string) => void
  active?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(path)}
      aria-current={active ? 'true' : undefined}
      className={`w-full truncate rounded px-2 py-1 text-left text-[13px] transition-colors ${
        active ? 'bg-highlight/15 text-highlight' : 'text-mist-muted hover:bg-slate-raised hover:text-mist'
      } ${className}`}
    >
      <PathLabel path={path} />
    </button>
  )
}

// Left side ka explorer: files role ke hisaab se groups mein (routes, components, libraries...),
// har group ki ginti ke saath, aur upar naam se filter. Storm ke "Pages / Components / Libraries"
// jaisa.
function Explorer({
  graph,
  selected,
  onOpen,
}: {
  graph: FileGraph
  selected: string | null
  onOpen: (path: string) => void
}) {
  const [filter, setFilter] = useState('')
  const paths = [...graph.files.keys()].filter((path) => matchesQuery(path, filter.trim()))

  return (
    <div className="flex min-h-0 flex-col border-b border-hairline md:border-r md:border-b-0">
      <div className="p-3">
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter files by name"
          aria-label="Filter files by name"
          className={`${inputClass} h-8 text-[13px]`}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-4 max-md:max-h-72">
        {paths.length === 0 && <p className="px-2 py-2 text-[13px] text-mist-faint">No file names match.</p>}
        {ROLES.map((role) => {
          const group = paths.filter((path) => graph.files.get(path)?.role === role.id)
          if (group.length === 0) return null
          return (
            <section key={role.id} className="mb-3">
              <h2 className="flex items-center gap-2 px-2 py-1 text-[12px] font-semibold">
                <span className={`size-1.5 rounded-full ${ROLE_COLORS[role.id]}`} aria-hidden="true" />
                <span className="flex-1">{role.label}</span>
                <span className="font-normal text-mist-faint tabular-nums">{formatNumber(group.length)}</span>
              </h2>
              <ul className="font-mono">
                {group.slice(0, PER_GROUP).map((path) => (
                  <li key={path}>
                    <FileButton path={path} onOpen={onOpen} active={path === selected} />
                  </li>
                ))}
              </ul>
              {group.length > PER_GROUP && (
                <p className="px-2 pt-1 text-[12px] text-mist-faint">
                  {formatNumber(group.length - PER_GROUP)} more; filter by name to find them.
                </p>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}

// Panel ki ek list: "Imported by 3" jaisa title aur neeche files. Khaali ho toh ek line mein bata
// deta hai.
function FileSection({
  label,
  empty,
  paths,
  onOpen,
}: {
  label: string
  empty: string
  paths: string[]
  onOpen: (path: string) => void
}) {
  return (
    <section aria-label={label} className="border-t border-hairline pt-4">
      <h3 className="text-[13px]">
        {label} <span className="font-normal text-mist-faint">{formatNumber(paths.length)}</span>
      </h3>
      {paths.length === 0 ? (
        <p className="pt-1.5 text-[13px] text-mist-faint">{empty}</p>
      ) : (
        <ul className="-mx-2 mt-1 font-mono">
          {paths.map((path) => (
            <li key={path}>
              <FileButton path={path} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// "Dependencies" view ka panel: kaun ise import karta hai, yeh kise import karti hai, aur jo files
// aur aage chain mein aati hain. Map sirf 10 files prati column dikhata hai; yahan poori list hai.
function DependencyDetails({
  graph,
  path,
  onOpen,
}: {
  graph: FileGraph
  path: string
  onOpen: (path: string) => void
}) {
  const chain = dependenciesOf(graph, path)
  const further = chain.filter((item) => item.depth > 1)
  return (
    <div className="space-y-5">
      <FileSection
        label="Imported by"
        empty="No file imports it."
        paths={graph.importedBy.get(path) ?? []}
        onOpen={onOpen}
      />
      <FileSection
        label="Imports"
        empty="It imports no other file here."
        paths={chain.filter((item) => item.depth === 1).map((item) => item.path)}
        onOpen={onOpen}
      />
      {further.length > 0 && (
        <section className="border-t border-hairline pt-4">
          <SectionTitle aside={formatNumber(further.length)}>Further down the chain</SectionTitle>
          <ReachList items={further} onOpen={onOpen} />
        </section>
      )}
    </div>
  )
}

// Reach ki list: har file ke saath kitne kadam door hai aur kis file ke raaste pahunchi ("via").
// Impact aur "further down the chain" dono isi se dikhte hain.
function ReachList({
  items,
  onOpen,
  graph,
}: {
  items: Reach[]
  onOpen: (path: string) => void
  graph?: FileGraph
}) {
  return (
    <ul className="divide-y divide-hairline rounded-lg border border-hairline">
      {items.map((item) => (
        <li key={item.path} className="px-1 py-1.5">
          <div className="font-mono">
            <FileButton path={item.path} onOpen={onOpen} />
          </div>
          <div className="flex items-center gap-2 px-2">
            {graph?.files.get(item.path)?.role === 'tests' && (
              <span className="rounded border border-hairline px-1.5 text-[11px] text-mist-muted">test</span>
            )}
            <span className="text-[12px] text-mist-faint">
              {item.depth === 1 ? 'direct' : `${item.depth} steps`}
              {item.via && (
                <>
                  {' via '}
                  <span className="font-mono">{item.via.split('/').pop()}</span>
                </>
              )}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

// "Impact" view ka panel (Storm ka change rehearsal): "Is file ko badla toh kya asar ho sakta hai?" Kitni
// files affected ho sakti hain, kitni direct aur kitni indirect, kitne tests dobara chalane layak
// hain, aur poori list. Saath mein saaf chetavani ki yeh andaaza hai, pakki baat nahi.
function ImpactDetails({
  graph,
  path,
  onOpen,
}: {
  graph: FileGraph
  path: string
  onOpen: (path: string) => void
}) {
  const reached = impactOf(graph, path)
  const direct = reached.filter((item) => item.depth === 1).length
  const tests = reached.filter((item) => graph.files.get(item.path)?.role === 'tests').length

  return (
    <div className="border-t border-hairline pt-4">
      <h3 className="text-[15px]">What if I change {path.split('/').pop()}?</h3>
      <p className="mt-3 text-3xl font-semibold tabular-nums">{formatNumber(reached.length)}</p>
      <p className="text-sm text-mist-muted">
        {reached.length === 1 ? 'file may be affected' : 'files may be affected'}: {direct} direct,{' '}
        {reached.length - direct} indirect
        {tests > 0 && `, including ${tests} ${tests === 1 ? 'test' : 'tests'} to rerun`}
      </p>
      <div className="mt-5">
        {reached.length === 0 ? (
          <p className="text-[13px] text-mist-faint">
            No file imports it, so a change stays inside this file (or reaches others in ways
            imports don&apos;t show, such as config or runtime lookups).
          </p>
        ) : (
          <ReachList items={reached} onOpen={onOpen} graph={graph} />
        )}
      </div>
      <p className="mt-4 text-[13px] text-mist-faint">
        A direct dependent imports the file; an indirect one is further down the chain. A
        dependency is a lead to check, not proof that something will break. Only imports Gitlas
        can read are counted.
      </p>
    </div>
  )
}

// Panel jab koi file chuni na ho: repo ki do ginti, aur sabse zyada import hone wali files, jahan se
// padhna shuru karna sabse faydemand hai.
function StartDetails({ graph, onOpen }: { graph: FileGraph; onOpen: (path: string) => void }) {
  const links = [...graph.importedBy.values()].reduce((sum, list) => sum + list.length, 0)
  const popular = mostImported(graph)
  return (
    <div>
      <h1 className="text-[16px]">Pick a file to map</h1>
      <p className="mt-1.5 text-[13px] text-mist-muted">
        See what it imports and what imports it, or switch to Impact to see every file a change
        could reach.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-2">
        {[
          { label: 'Files', value: graph.files.size },
          { label: 'Links', value: links },
        ].map((stat) => (
          <div key={stat.label} className="rounded-lg border border-hairline bg-slate px-3 py-2">
            <dt className="text-[12px] text-mist-faint">{stat.label}</dt>
            <dd className="font-semibold tabular-nums">{formatNumber(stat.value)}</dd>
          </div>
        ))}
      </dl>
      {popular.length > 0 && (
        <>
          <h2 className="mt-6 text-[13px]">Most depended on</h2>
          <ul className="-mx-2 mt-1">
            {popular.map((item) => (
              <li key={item.path}>
                <FileButton path={item.path} onOpen={onOpen} />
                <span className="block px-2 pb-1 text-[12px] text-mist-faint">
                  imported by {item.count}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

// Panel jab file chuni ho: naam, role, "Read the file / Ask / GitHub" ke links, aur chune hue view ki
// poori jaankari.
function FileDetails({
  repo,
  graph,
  path,
  view,
  onOpen,
}: {
  repo: RepositoryDetail
  graph: FileGraph
  path: string
  view: View
  onOpen: (path: string) => void
}) {
  const question = encodeURIComponent(`What could break if I change ${path}, and what should I retest?`)
  return (
    <div>
      <h1 className="text-sm font-normal">
        <PathLabel path={path} />
      </h1>
      <p className="mt-1 text-[12px] text-mist-faint">
        {ROLES.find((role) => role.id === graph.files.get(path)?.role)?.label}
      </p>
      <div className="mt-4 mb-5 flex flex-wrap gap-2">
        <ButtonLink to={fileLink(repo.id, path)} className="h-8 px-2.5 text-[13px]">
          <FolderTree className="size-3.5" aria-hidden="true" />
          Read the file
        </ButtonLink>
        <a
          href={githubLines(repo.html_url, repo.commit_sha, path)}
          target="_blank"
          rel="noreferrer noopener"
          className={buttonClass('secondary', 'h-8 px-2.5 text-[13px]')}
        >
          GitHub
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        <ButtonLink to={`${repoPath(repo.id, 'ask')}?q=${question}`} className="h-8 px-2.5 text-[13px]">
          <MessageSquareText className="size-3.5" aria-hidden="true" />
          Ask about a change
        </ButtonLink>
      </div>
      {view === 'dependencies' ? (
        <DependencyDetails graph={graph} path={path} onOpen={onOpen} />
      ) : (
        <ImpactDetails graph={graph} path={path} onOpen={onOpen} />
      )}
      <p className="mt-8 text-[12px] text-mist-faint">
        Read from imports at commit{' '}
        <Link to={repoPath(repo.id)} className="font-mono hover:text-mist">
          {repo.commit_sha?.slice(0, 7)}
        </Link>
        ; nothing was run.
      </p>
    </div>
  )
}

const ZOOM_BUTTON =
  'grid size-8 place-items-center rounded-md transition-colors hover:bg-slate-raised hover:text-mist'

const VIEWS = [
  { id: 'dependencies', label: 'Dependencies', icon: Waypoints },
  { id: 'impact', label: 'Impact', icon: GitBranch },
] as const

// Beech ka hissa: upar views aur zoom ke buttons, neeche map ka canvas. File chuni na ho toh poore
// repo ki jhalak dikhata hai. Jo files map pe nahi aayi unki ginti neeche likhi hoti hai.
function MapBoard({
  graph,
  selected,
  view,
  onOpen,
  onView,
}: {
  graph: FileGraph
  selected: string | null
  view: View
  onOpen: (path: string) => void
  onView: (view: View) => void
}) {
  const [zoom, setZoom] = useState(1)
  const plan = useMemo(() => {
    if (!selected) return planOverview(graph)
    return view === 'impact' ? planImpact(graph, selected) : planDependencies(graph, selected)
  }, [graph, selected, view])
  // Ek kadam zoom in ya out, 50% se 150% ke beech.
  const changeZoom = (by: number) => setZoom((now) => Math.min(1.5, Math.max(0.5, now + by)))

  return (
    <div className="flex h-[30rem] min-w-0 flex-col border-b border-hairline xl:h-auto xl:min-h-0 xl:border-r xl:border-b-0">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-hairline px-3">
        <div className="flex h-full gap-1" role="radiogroup" aria-label="Read the map">
          {VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={view === option.id}
              disabled={!selected}
              onClick={() => onView(option.id)}
              className={`flex items-center gap-2 border-b-2 px-3 text-[13px] font-medium transition-colors disabled:opacity-50 ${
                selected && view === option.id
                  ? 'border-highlight text-mist'
                  : 'border-transparent text-mist-muted enabled:hover:text-mist'
              }`}
            >
              <option.icon className="size-3.5" aria-hidden="true" />
              {option.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 text-[12px] text-mist-muted">
          <button type="button" className={ZOOM_BUTTON} aria-label="Zoom out" onClick={() => changeZoom(-0.25)}>
            <Minus className="size-3.5" aria-hidden="true" />
          </button>
          <span className="w-9 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" className={ZOOM_BUTTON} aria-label="Zoom in" onClick={() => changeZoom(0.25)}>
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <MapCanvas
        plan={plan}
        graph={graph}
        selected={selected}
        onOpen={onOpen}
        zoom={zoom}
        className="min-h-0 flex-1 bg-black"
      />
      {plan.hidden > 0 && (
        <p className="shrink-0 border-t border-hairline px-4 py-2 text-[12px] text-mist-faint">
          {selected
            ? `${formatNumber(plan.hidden)} more in the list, left off the map to keep it readable.`
            : `The most connected files. ${formatNumber(plan.hidden)} others are in the file list.`}
        </p>
      )}
    </div>
  )
}

// Index ho chuke repo ka Map page: left mein explorer, beech mein map, right mein chuni file ki
// jaankari. Chuni file aur view URL (?path=, ?view=) mein rehte hain, taaki link share karne pe wahi
// dikhe.
function MapReady({ repo }: { repo: RepositoryDetail }) {
  const graphQuery = useGraph(repo.id, repo.commit_sha)
  const [params, setParams] = useSearchParams()
  const graph = useMemo(() => (graphQuery.data ? buildGraph(graphQuery.data.files) : null), [graphQuery.data])
  const requested = params.get('path')
  const selected = requested && graph?.files.has(requested) ? requested : null
  const view: View = params.get('view') === 'impact' ? 'impact' : 'dependencies'

  // File chunta hai aur jo view khula tha wahi rakhta hai.
  const open = (path: string) => setParams({ path, view })
  // Dependencies aur Impact ke beech badalta hai, chuni file wahi rehti hai.
  const switchView = (next: View) => selected && setParams({ path: selected, view: next })

  if (graphQuery.isPending) return <PageLoader label="Loading the map" />
  if (graphQuery.isError) {
    return (
      <div className="p-6">
        <ErrorNotice error={graphQuery.error} onRetry={() => void graphQuery.refetch()} />
      </div>
    )
  }
  if (!graph || graph.files.size === 0) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <EmptyState title="Nothing to map">
          The map follows imports in Python, JavaScript and TypeScript files, and this repository
          has none of those indexed.
        </EmptyState>
      </div>
    )
  }

  return (
    <div className="md:grid md:h-[calc(100dvh-3rem)] md:grid-cols-[14rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
      <Explorer graph={graph} selected={selected} onOpen={open} />
      <div className="min-w-0 md:overflow-y-auto xl:grid xl:grid-cols-[minmax(0,1fr)_18rem] xl:grid-rows-[minmax(0,1fr)] xl:overflow-hidden">
        <MapBoard graph={graph} selected={selected} view={view} onOpen={open} onView={switchView} />
        <aside aria-label="Structure" className="min-w-0 px-4 py-5 xl:overflow-y-auto">
          {selected ? (
            <FileDetails repo={repo} graph={graph} path={selected} view={view} onOpen={open} />
          ) : (
            <StartDetails graph={graph} onOpen={open} />
          )}
        </aside>
      </div>
    </div>
  )
}

// Map tab ka entry: repo ready ho toh MapReady, warna NotReady (progress ya error).
export function DependencyMap() {
  const repo = useRepo()
  return repo.status === 'ready' ? <MapReady repo={repo} /> : <NotReady repo={repo} />
}
