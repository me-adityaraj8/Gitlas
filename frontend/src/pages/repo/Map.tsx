/**
 * The dependency map: pick a file, then read it both ways. "Dependencies" shows
 * what it imports and what imports it; "Impact" follows the chain to every file
 * a change could reach. The whole graph arrives in one request, so moving
 * between files needs no more.
 */
import { ArrowRight, ExternalLink, FolderTree, MessageSquareText } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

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
import { matchesQuery } from '../../lib/match'
import { useGraph } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink, repoPath } from '../../lib/repoPages'
import { buttonClass, inputClass } from '../../lib/styles'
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
        active ? 'bg-slate-raised text-mist' : 'text-mist-muted hover:bg-slate-raised hover:text-mist'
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
              <h2 className="flex justify-between px-2 py-1 text-[12px] font-normal text-mist-faint">
                {role.label}
                <span className="tabular-nums">{formatNumber(group.length)}</span>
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

// "Dependencies" view: beech mein chuni file, left mein jo ise import karti hain, right mein jo yeh
// import karti hai. Neeche woh files jo aur aage chain mein aati hain. Map ko dono taraf se padhna
// isi ka matlab hai.
function DependencyView({
  graph,
  path,
  onOpen,
}: {
  graph: FileGraph
  path: string
  onOpen: (path: string) => void
}) {
  const importers = graph.importedBy.get(path) ?? []
  const chain = dependenciesOf(graph, path)
  const direct = chain.filter((item) => item.depth === 1)
  const further = chain.filter((item) => item.depth > 1)

  return (
    <div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
        <section aria-label="Imported by" className="rounded-lg border border-hairline p-3">
          <h3 className="px-2 text-[13px] text-mist-faint">Imported by {importers.length}</h3>
          {importers.length === 0 ? (
            <p className="px-2 pt-2 text-[13px] text-mist-faint">No file imports it.</p>
          ) : (
            <ul className="mt-1 font-mono">
              {importers.map((item) => (
                <li key={item}>
                  <FileButton path={item} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <ArrowRight className="mx-auto hidden size-4 self-center text-mist-faint lg:block" aria-hidden="true" />
        <div className="self-center rounded-lg border border-highlight/40 bg-highlight/5 px-4 py-3 text-[13px]">
          <PathLabel path={path} />
        </div>
        <ArrowRight className="mx-auto hidden size-4 self-center text-mist-faint lg:block" aria-hidden="true" />
        <section aria-label="Imports" className="rounded-lg border border-hairline p-3">
          <h3 className="px-2 text-[13px] text-mist-faint">Imports {direct.length}</h3>
          {direct.length === 0 ? (
            <p className="px-2 pt-2 text-[13px] text-mist-faint">It imports no other file here.</p>
          ) : (
            <ul className="mt-1 font-mono">
              {direct.map((item) => (
                <li key={item.path}>
                  <FileButton path={item.path} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {further.length > 0 && (
        <section className="mt-8">
          <SectionTitle aside={`${further.length} files`}>Further down the chain</SectionTitle>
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
        <li key={item.path} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5">
          <div className="min-w-0 flex-1 font-mono">
            <FileButton path={item.path} onOpen={onOpen} />
          </div>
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
        </li>
      ))}
    </ul>
  )
}

// "Impact" view (Storm ka change rehearsal): "Is file ko badla toh kya asar ho sakta hai?" Kitni
// files affected ho sakti hain, kitni direct aur kitni indirect, kitne tests dobara chalane layak
// hain, aur poori list. Saath mein saaf chetavani ki yeh andaaza hai, pakki baat nahi.
function ImpactView({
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
    <div>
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

// Index ho chuke repo ka Map page: left mein explorer, right mein chuni file ke dono views. Chuni
// file aur view URL (?path=, ?view=) mein rehte hain, taaki link share karne pe wahi dikhe.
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

  const question = selected
    ? encodeURIComponent(`What could break if I change ${selected}, and what should I retest?`)
    : ''

  return (
    <div className="md:grid md:h-[calc(100dvh-3rem)] md:grid-cols-[17rem_minmax(0,1fr)]">
      <Explorer graph={graph} selected={selected} onOpen={open} />
      <div className="min-h-0 min-w-0 overflow-y-auto px-6 py-6">
        {!selected ? (
          <div className="max-w-xl">
            <h1 className="text-lg">Pick a file to map</h1>
            <p className="mt-1.5 text-sm text-mist-muted">
              See what it imports and what imports it, or switch to Impact to see every file a
              change could reach. {formatNumber(graph.files.size)} files are on the map.
            </p>
            {mostImported(graph).length > 0 && (
              <>
                <h2 className="mt-6 text-[13px] font-normal text-mist-faint">
                  Most depended on, a good place to start
                </h2>
                <ul className="mt-2 space-y-0.5 font-mono">
                  {mostImported(graph).map((item) => (
                    <li key={item.path} className="flex items-center gap-3">
                      <FileButton path={item.path} onOpen={open} className="flex-1" />
                      <span className="shrink-0 font-sans text-[12px] text-mist-faint">
                        imported by {item.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-sm font-normal">
                  <PathLabel path={selected} />
                </h1>
                <p className="mt-1 text-[12px] text-mist-faint">
                  {ROLES.find((role) => role.id === graph.files.get(selected)?.role)?.label}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ButtonLink to={fileLink(repo.id, selected)} variant="ghost" className="h-8">
                  <FolderTree className="size-4" aria-hidden="true" />
                  Read the file
                </ButtonLink>
                <ButtonLink to={`${repoPath(repo.id, 'ask')}?q=${question}`} variant="ghost" className="h-8">
                  <MessageSquareText className="size-4" aria-hidden="true" />
                  Ask about a change
                </ButtonLink>
                <a
                  href={githubLines(repo.html_url, repo.commit_sha, selected)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={buttonClass('secondary', 'h-8')}
                >
                  GitHub
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div
              className="mt-5 mb-6 inline-flex rounded-md border border-hairline p-0.5"
              role="radiogroup"
              aria-label="Read the map"
            >
              {(['dependencies', 'impact'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={view === option}
                  onClick={() => switchView(option)}
                  className={`rounded px-3 py-1 text-[13px] transition-colors ${
                    view === option ? 'bg-slate-raised text-mist' : 'text-mist-muted hover:text-mist'
                  }`}
                >
                  {option === 'dependencies' ? 'Dependencies' : 'Impact'}
                </button>
              ))}
            </div>

            {view === 'dependencies' ? (
              <DependencyView graph={graph} path={selected} onOpen={open} />
            ) : (
              <ImpactView graph={graph} path={selected} onOpen={open} />
            )}
            <p className="mt-8 text-[12px] text-mist-faint">
              Read from imports at commit{' '}
              <Link to={repoPath(repo.id)} className="font-mono hover:text-mist">
                {repo.commit_sha?.slice(0, 7)}
              </Link>
              ; nothing was run.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

// Map tab ka entry: repo ready ho toh MapReady, warna NotReady (progress ya error).
export function DependencyMap() {
  const repo = useRepo()
  return repo.status === 'ready' ? <MapReady repo={repo} /> : <NotReady repo={repo} />
}
