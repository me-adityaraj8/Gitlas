/**
 * The dependency map, as a workspace: files on the left, the drawing in the
 * middle, and the chosen file's details on the right. "Dependencies" shows what
 * a file imports and what imports it; "Impact" follows the chain to every file a
 * change could reach. The whole graph arrives in one request, so moving between
 * files needs no more.
 */
import { ExternalLink, FolderTree, GitBranch, Map as MapIcon, Waypoints } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'

import { ExplainPanel } from '../../components/ExplainPanel'
import { MapCanvas } from '../../components/MapCanvas'
import { NotReady } from '../../components/NotReady'
import { RoleIcon } from '../../components/RoleIcon'
import {
  ButtonLink,
  EmptyState,
  ErrorNotice,
  PageLoader,
  PathLabel,
  SectionTitle,
} from '../../components/ui'
import { buildAreas } from '../../lib/areas'
import { formatNumber, githubLines, languageLabel } from '../../lib/format'
import { MAPPED_LABEL, MAPPED_LANGUAGES, ROLES, buildGraph, dependenciesOf, impactOf, mostImported } from '../../lib/graph'
import type { FileGraph, Reach } from '../../lib/graph'
import { planDependencies, planImpact, planOverview } from '../../lib/mapLayout'
import { matchesQuery } from '../../lib/match'
import { useGraph } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink, repoPath } from '../../lib/repoPages'
import { buttonClass, inputClass } from '../../lib/styles'
import type { FileRole, RepositoryDetail } from '../../lib/types'
import { useFullScreen } from '../../lib/useFullScreen'

export type View = 'dependencies' | 'impact'

/** What the map shows. The page keeps it in its address; the front page keeps it in state. */
export type MapState = { path: string | null; view: View; show: FileRole | null }

const PER_GROUP = 200 // more than this in one group: filter to find the rest

// Ek file ka button: map pe kisi bhi file pe click karke usi ko chun lete ho. Saari lists (explorer,
// imports, impact) yahi button use karti hain.
export function FileButton({
  path,
  onOpen,
  active = false,
  inside = '',
}: {
  path: string
  onOpen: (path: string) => void
  active?: boolean
  /** The folder already named above this button, left out of its label. */
  inside?: string
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(path)}
      aria-current={active ? 'true' : undefined}
      title={path}
      className={`w-full truncate rounded px-2 py-1 text-left text-[13px] transition-colors [&_wbr]:hidden ${
        active ? 'bg-accent/10 text-accent' : 'text-ink-muted hover:bg-raised hover:text-ink'
      }`}
    >
      <PathLabel path={path.startsWith(`${inside}/`) ? path.slice(inside.length + 1) : path} />
    </button>
  )
}

// Explorer ki ek category row (On the map, Components, Tests...). Click karne se list aur map dono
// pe sirf wahi files dikhti hain.
function RoleRow({
  label,
  count,
  icon,
  active,
  onClick,
}: {
  label: string
  count: number
  icon: ReactNode
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] transition-colors ${
        active ? 'bg-raised font-medium text-ink' : 'text-ink-muted hover:text-ink'
      }`}
    >
      {icon}
      <span className="flex-1">{label}</span>
      <span className="text-[12px] text-ink-faint tabular-nums">{formatNumber(count)}</span>
    </button>
  )
}

// Left side ka explorer: upar categories (role ke hisaab se filter), phir naam se filter aur files ki
// list. List folder ke hisaab se bani hai aur har folder ka rang map wala hi hai, isliye yahi map ke
// rangon ki chaabi (key) bhi hai.
function Explorer({
  graph,
  selected,
  role,
  onOpen,
  onRole,
}: {
  graph: FileGraph
  selected: string | null
  role: FileRole | null
  onOpen: (path: string) => void
  onRole: (role: FileRole | null) => void
}) {
  const [filter, setFilter] = useState('')
  const files = [...graph.files.values()]
  const matching = files.filter((file) => matchesQuery(file.path, filter.trim()))
  const kinds = ROLES.map((item) => ({
    ...item,
    count: files.filter((file) => file.role === item.id).length,
  })).filter((item) => item.count > 0 || item.id === role)

  const areas = useMemo(() => buildAreas(graph), [graph])
  const groups = areas.list
    .map((area) => ({
      ...area,
      paths: matching
        .filter((file) => (!role || file.role === role) && areas.areaOf(file.path) === area)
        .map((file) => file.path),
    }))
    .filter((group) => group.paths.length > 0)

  return (
    <div className="flex min-h-0 flex-col border-b border-line md:border-r md:border-b-0">
      <div role="group" aria-label="Show on the map" className="p-2">
        <RoleRow
          label="On the map"
          count={files.length}
          icon={<MapIcon className="size-3.5 shrink-0" aria-hidden="true" />}
          active={role === null}
          onClick={() => onRole(null)}
        />
        {kinds.map((item) => (
          <RoleRow
            key={item.id}
            label={item.label}
            count={item.count}
            icon={<RoleIcon role={item.id} />}
            active={role === item.id}
            onClick={() => onRole(item.id)}
          />
        ))}
      </div>
      <div className="border-t border-line p-2">
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Find a file"
          aria-label="Find a file by name"
          className={`${inputClass} h-8 text-[13px]`}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-4 max-md:max-h-56">
        {groups.length === 0 && <p className="px-2 py-2 text-[13px] text-ink-faint">No file names match.</p>}
        {groups.map((group) => (
          <section key={group.name} className="mb-3">
            <h2 className="sticky top-0 flex items-center gap-2 bg-canvas px-2 py-1.5 font-mono text-[12.5px] font-medium">
              <span className="h-3 w-4 rounded-[2px]" style={{ background: group.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{group.name}</span>
              <span className="font-normal text-ink-faint tabular-nums">{formatNumber(group.paths.length)}</span>
            </h2>
            <ul className="font-mono">
              {group.paths.slice(0, PER_GROUP).map((path) => (
                <li key={path}>
                  <FileButton path={path} onOpen={onOpen} active={path === selected} inside={group.name} />
                </li>
              ))}
            </ul>
            {group.paths.length > PER_GROUP && (
              <p className="px-2 pt-1 text-[12px] text-ink-faint">
                {formatNumber(group.paths.length - PER_GROUP)} more; type a name to find them.
              </p>
            )}
          </section>
        ))}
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
    <section aria-label={label} className="border-t border-line pt-4">
      <h3 className="text-[13px]">
        {label} <span className="font-normal text-ink-faint">{formatNumber(paths.length)}</span>
      </h3>
      {paths.length === 0 ? (
        <p className="pt-1.5 text-[13px] text-ink-faint">{empty}</p>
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
export function DependencyDetails({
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
        <section className="border-t border-line pt-4">
          <SectionTitle aside={formatNumber(further.length)}>Further down the chain</SectionTitle>
          <ReachList items={further} onOpen={onOpen} />
        </section>
      )}
    </div>
  )
}

// Reach ki list: har file ke saath kitne kadam door hai aur kis file ke raaste pahunchi ("via").
// Impact aur "further down the chain" dono isi se dikhte hain.
export function ReachList({
  items,
  onOpen,
  graph,
}: {
  items: Reach[]
  onOpen: (path: string) => void
  graph?: FileGraph
}) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line">
      {items.map((item) => (
        <li key={item.path} className="px-1 py-1.5">
          <div className="font-mono">
            <FileButton path={item.path} onOpen={onOpen} />
          </div>
          <div className="flex items-center gap-2 px-2">
            {graph?.files.get(item.path)?.role === 'tests' && (
              <span className="rounded border border-line px-1.5 text-[11px] text-ink-muted">test</span>
            )}
            <span className="text-[12px] text-ink-faint">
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
export function ImpactDetails({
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
    <div className="border-t border-line pt-4">
      <h3 className="text-[15px]">What if I change {path.split('/').pop()}?</h3>
      <p className="mt-3 text-3xl font-semibold tabular-nums">{formatNumber(reached.length)}</p>
      <p className="text-sm text-ink-muted">
        {reached.length === 1 ? 'file may be affected' : 'files may be affected'}: {direct} direct,{' '}
        {reached.length - direct} indirect
        {tests > 0 && `, including ${tests} ${tests === 1 ? 'test' : 'tests'} to rerun`}
      </p>
      <div className="mt-5">
        {reached.length === 0 ? (
          <p className="text-[13px] text-ink-faint">
            No file imports it, so a change stays inside this file (or reaches others in ways
            imports don&apos;t show, such as config or runtime lookups).
          </p>
        ) : (
          <ReachList items={reached} onOpen={onOpen} graph={graph} />
        )}
      </div>
      <p className="mt-4 text-[13px] text-ink-faint">
        A direct dependent imports the file; an indirect one is further down the chain. A
        dependency is a lead to check, not proof that something will break. Only imports Gitlas
        can read are counted.
      </p>
    </div>
  )
}

// Batata hai ki map pe repo ki saari files kyun nahi hain: shell script ya docs mein import hote hi
// nahi, isliye unhe jodne ko kuch nahi. Iske bina "2,382 files" aur map ki ginti galat lagti hai.
function NotOnMap({ repo, mapped }: { repo: RepositoryDetail; mapped: number }) {
  const others = (repo.insights?.languages ?? [])
    .filter((item) => !MAPPED_LANGUAGES.includes(item.language))
    .sort((a, b) => b.files - a.files)
    .slice(0, 2)
    .map((item) => languageLabel(item.language))
  const count = repo.files_indexed - mapped
  if (count <= 0) return null
  return (
    <p className="mt-3 text-[13px] text-ink-muted">
      {formatNumber(count)} other indexed {count === 1 ? 'file is' : 'files are'} not on the map
      {others.length > 0 && `, mostly ${others.join(' and ')}`}. It follows imports, which Gitlas reads in{' '}
      {MAPPED_LABEL} files.
    </p>
  )
}

// Panel jab koi file chuni na ho: repo ki do ginti, aur sabse zyada import hone wali files, jahan se
// padhna shuru karna sabse faydemand hai.
export function StartDetails({
  graph,
  onOpen,
  repo,
}: {
  graph: FileGraph
  onOpen: (path: string) => void
  repo?: RepositoryDetail
}) {
  const links = [...graph.importedBy.values()].reduce((sum, list) => sum + list.length, 0)
  const popular = mostImported(graph)
  return (
    <div>
      <h2 className="text-[16px]">Pick a file to map</h2>
      <p className="mt-1.5 text-[13px] text-ink-muted">
        See what it imports and what imports it, or switch to Impact to see every file a change
        could reach.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-2">
        {[
          { label: 'Files', value: graph.files.size },
          { label: 'Links', value: links },
        ].map((stat) => (
          <div key={stat.label} className="rounded-lg border border-line bg-panel px-3 py-2">
            <dt className="text-[12px] text-ink-faint">{stat.label}</dt>
            <dd className="font-semibold tabular-nums">{formatNumber(stat.value)}</dd>
          </div>
        ))}
      </dl>
      {repo && <NotOnMap repo={repo} mapped={graph.files.size} />}
      {popular.length > 0 && (
        <>
          <h3 className="mt-6 text-[13px]">Most depended on</h3>
          <ul className="-mx-2 mt-1">
            {popular.map((item) => (
              <li key={item.path}>
                <FileButton path={item.path} onOpen={onOpen} />
                <span className="block px-2 pb-1 text-[12px] text-ink-faint">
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

// Panel jab file chuni ho: naam, role, "Read the file" aur GitHub ke links, aur chune hue view ki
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
  return (
    <div>
      <h2 className="text-sm font-normal">
        <PathLabel path={path} />
      </h2>
      <p className="mt-1 text-[12px] text-ink-faint">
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
      </div>
      {view === 'dependencies' ? (
        <DependencyDetails graph={graph} path={path} onOpen={onOpen} />
      ) : (
        <ImpactDetails graph={graph} path={path} onOpen={onOpen} />
      )}
      <p className="mt-8 text-[12px] text-ink-faint">
        Read from imports at commit{' '}
        <Link to={repoPath(repo.id)} className="font-mono hover:text-ink">
          {repo.commit_sha?.slice(0, 7)}
        </Link>
        ; nothing was run.
      </p>
    </div>
  )
}

const VIEWS = [
  { id: 'dependencies', label: 'Dependencies', icon: Waypoints },
  { id: 'impact', label: 'Impact', icon: GitBranch },
] as const

const TAB_CLASS =
  'inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition-colors disabled:opacity-45'

// Tab ka style: chuna hua tab uthta hua dikhta hai, baaki halke. Map ke upar aur panel ke upar dono
// jagah yahi use hota hai.
function tabClass(active: boolean): string {
  return `${TAB_CLASS} ${active ? 'bg-raised text-ink' : 'text-ink-muted enabled:hover:text-ink'}`
}

// Beech ka hissa: upar views, neeche map ka canvas. "Whole repo" chuni file hata ke poore repo
// ki jhalak pe le aata hai (full screen mein wapas aane ka yahi raasta hai). Jo files map pe nahi aayi unki ginti upar right mein likhi hoti hai.
function MapBoard({
  graph,
  selected,
  view,
  role,
  onOpen,
  onView,
  onWhole,
  wheelPans,
  full,
  onFull,
}: {
  graph: FileGraph
  selected: string | null
  view: View
  role: FileRole | null
  onOpen: (path: string) => void
  onView: (view: View) => void
  onWhole: () => void
  wheelPans: boolean
  full: boolean
  onFull: () => void
}) {
  const plan = useMemo(() => {
    if (!selected) return planOverview(graph, role)
    return view === 'impact' ? planImpact(graph, selected, role) : planDependencies(graph, selected, role)
  }, [graph, selected, view, role])

  return (
    <div
      className={`flex min-w-0 flex-col border-line ${
        full ? 'min-h-0 flex-1' : 'h-[32rem] border-b xl:h-auto xl:min-h-0 xl:border-r xl:border-b-0'
      }`}
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-2">
        <div className="flex gap-1" role="radiogroup" aria-label="Read the map">
          <button
            type="button"
            role="radio"
            aria-checked={selected === null}
            onClick={onWhole}
            className={tabClass(selected === null)}
          >
            <MapIcon className="size-3.5" aria-hidden="true" />
            <span className="max-sm:sr-only">Whole repo</span>
          </button>
          {VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected !== null && view === option.id}
              disabled={!selected}
              onClick={() => onView(option.id)}
              className={tabClass(selected !== null && view === option.id)}
            >
              <option.icon className="size-3.5" aria-hidden="true" />
              {option.label}
            </button>
          ))}
        </div>
        {plan.hidden > 0 && (
          <p className="truncate pr-2 text-[12px] text-ink-faint max-sm:hidden">
            {selected
              ? `${formatNumber(plan.hidden)} more in the list`
              : `Most connected files, ${formatNumber(plan.hidden)} more in the list`}
          </p>
        )}
      </div>
      <MapCanvas
        key={`${selected}|${view}|${role}`}
        plan={plan}
        graph={graph}
        selected={selected}
        onOpen={onOpen}
        view={view}
        wheelPans={wheelPans || full}
        full={full}
        onFull={onFull}
        className="min-h-0 flex-1"
      />
    </div>
  )
}

// Right side ka panel: file chuni ho toh do tabs, "Structure" (rishte aur impact) aur "Explain"
// (us file pe sawaal). File na ho toh shuruaat ki jaankari.
function SidePanel({
  repo,
  graph,
  selected,
  view,
  onOpen,
}: {
  repo: RepositoryDetail
  graph: FileGraph
  selected: string | null
  view: View
  onOpen: (path: string) => void
}) {
  const [tab, setTab] = useState<'structure' | 'explain'>('structure')
  if (!selected) {
    return (
      <aside aria-label="Structure" className="min-w-0 overflow-y-auto px-4 pt-5 pb-16">
        <StartDetails graph={graph} onOpen={onOpen} repo={repo} />
      </aside>
    )
  }
  return (
    <aside aria-label="Chosen file" className="flex min-h-0 min-w-0 flex-col">
      <div role="radiogroup" aria-label="Panel" className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-2">
        {(['structure', 'explain'] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={tab === option}
            onClick={() => setTab(option)}
            className={tabClass(tab === option)}
          >
            {option === 'structure' ? 'Structure' : 'Explain'}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-14">
        {tab === 'explain' ? (
          <ExplainPanel key={selected} repo={repo} path={selected} />
        ) : (
          <div className="px-4 py-5">
            <FileDetails repo={repo} graph={graph} path={selected} view={view} onOpen={onOpen} />
          </div>
        )}
      </div>
    </aside>
  )
}

// Map ka poora workspace: left mein explorer, beech mein map, right mein `panel`. Front page bhi
// yahi use karta hai, isliye wahan jo dikhta hai woh asli app hi hai. Wahan `wheelPans` band rehta
// hai, warna mouse ka wheel page scroll karne ke bajaye map khiskata.
export function MapWorkspace({
  graph,
  state: { path: selected, view, show: role },
  onChange,
  panel,
  wheelPans = true,
  className = '',
}: {
  graph: FileGraph
  state: MapState
  onChange: (changes: Partial<MapState>) => void
  panel: ReactNode
  wheelPans?: boolean
  className?: string
}) {
  const { box, full, toggle } = useFullScreen()
  return (
    <div className={`md:grid md:grid-cols-[14rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] ${className}`}>
      <Explorer
        graph={graph}
        selected={selected}
        role={role}
        onOpen={(path) => onChange({ path })}
        onRole={(show) => onChange({ show })}
      />
      <div
        ref={box}
        className={
          full
            ? 'fixed inset-0 z-50 flex bg-canvas'
            : 'min-w-0 md:overflow-y-auto xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:grid-rows-[minmax(0,1fr)] xl:overflow-hidden'
        }
      >
        <MapBoard
          graph={graph}
          selected={selected}
          view={view}
          role={role}
          onOpen={(path) => onChange({ path })}
          onView={(next) => onChange({ view: next })}
          onWhole={() => onChange({ path: null })}
          wheelPans={wheelPans}
          full={full}
          onFull={toggle}
        />
        {/* Full screen keeps the map wide until a file is chosen. */}
        <div className={full ? `w-80 border-l border-line max-md:hidden ${selected ? 'grid' : 'hidden'}` : 'contents'}>
          {panel}
        </div>
      </div>
    </div>
  )
}

// Index ho chuke repo ka Map page. Chuni file, view aur category URL (?path=, ?view=, ?show=) mein
// rehte hain, taaki link share karne pe wahi dikhe.
function MapReady({ repo }: { repo: RepositoryDetail }) {
  const graphQuery = useGraph(repo.id, repo.commit_sha)
  const [params, setParams] = useSearchParams()
  const graph = useMemo(() => (graphQuery.data ? buildGraph(graphQuery.data.files) : null), [graphQuery.data])
  const requested = params.get('path')
  const selected = requested && graph?.files.has(requested) ? requested : null
  const view: View = params.get('view') === 'impact' ? 'impact' : 'dependencies'
  const role = ROLES.find((item) => item.id === params.get('show'))?.id ?? null

  // URL mein sirf badli hui cheez likhta hai (file, view ya category), baaki waisi hi rehti hai.
  function change(changes: Partial<MapState>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next)
  }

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
          The map follows imports in {MAPPED_LABEL} files, and this repository has none of those
          indexed.
        </EmptyState>
      </div>
    )
  }

  return (
    <>
      <h1 className="sr-only">Map of {repo.full_name}</h1>
      <MapWorkspace
        graph={graph}
        state={{ path: selected, view, show: role }}
        onChange={change}
        className="md:h-[calc(100dvh-3rem)]"
        panel={
          <SidePanel
            repo={repo}
            graph={graph}
            selected={selected}
            view={view}
            onOpen={(path) => change({ path })}
          />
        }
      />
    </>
  )
}

// Map tab ka entry: repo ready ho toh MapReady, warna NotReady (progress ya error).
export function DependencyMap() {
  const repo = useRepo()
  return repo.status === 'ready' ? <MapReady repo={repo} /> : <NotReady repo={repo} />
}
