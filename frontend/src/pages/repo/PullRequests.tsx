/**
 * Checks a pull request against the map: the files it changes light up, with
 * everything that imports them, and the tests worth rerunning are listed. GitHub
 * says which files changed; the rest comes from the import graph, in the browser.
 */
import { Check, Copy, ExternalLink, GitPullRequest, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { MapCanvas } from '../../components/MapCanvas'
import { NotReady } from '../../components/NotReady'
import {
  Button,
  EmptyState,
  ErrorNotice,
  PageLoader,
  PathLabel,
  SectionTitle,
  Spinner,
} from '../../components/ui'
import { formatNumber, relativeTime, shortSha } from '../../lib/format'
import { buildGraph } from '../../lib/graph'
import type { FileGraph } from '../../lib/graph'
import { planChanges, planOverview } from '../../lib/mapLayout'
import { checkPull, nameOnMap, parsePull } from '../../lib/pulls'
import type { PullCheck } from '../../lib/pulls'
import { useGraph, usePull, usePulls } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink, repoPath } from '../../lib/repoPages'
import { inputClass } from '../../lib/styles'
import type { PullFile, PullRequest, RepositoryDetail } from '../../lib/types'
import { useFullScreen } from '../../lib/useFullScreen'
import { ReachList } from './Map'

const STATES: Record<PullRequest['state'], string> = {
  open: 'text-ready',
  merged: 'text-water',
  closed: 'text-failed',
}

const SHOWN = 8 // of a list, until "Show all" is clicked

// Lambi list ki pehli kuch cheezein dikhata hai aur baaki "Show all" pe. Ek bade pull request mein
// sau files ho sakti hain, aur teeno lists khuli hon toh neeche wali tak koi pahunchta hi nahi.
function Folded<T>({ items, children }: { items: T[]; children: (shown: T[]) => ReactNode }) {
  const [all, setAll] = useState(false)
  return (
    <>
      {children(all ? items : items.slice(0, SHOWN))}
      {!all && items.length > SHOWN && (
        <button type="button" onClick={() => setAll(true)} className="mt-2.5 text-[13px] text-ink-muted underline hover:text-ink">
          Show all {formatNumber(items.length)}
        </button>
      )}
    </>
  )
}

// Link ya number likhne ka box. Galat link ho toh request bhejne se pehle hi bata deta hai.
function PullForm({ fullName, onCheck }: { fullName: string; onCheck: (number: number) => void }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  // Text se number nikaal ke page ko deta hai, ya problem dikhata hai.
  function submit(event: FormEvent) {
    event.preventDefault()
    const result = parsePull(text, fullName)
    setProblem('problem' in result ? result.problem : null)
    if ('number' in result) onCheck(result.number)
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor="pull" className="text-[13px] font-medium">
        Pull request link or number
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="pull"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={`${fullName}/pull/…`}
          autoComplete="off"
          aria-describedby={problem ? 'pull-problem' : undefined}
          aria-invalid={problem ? true : undefined}
          className={`${inputClass} min-w-0`}
        />
        <Button type="submit" variant="primary" className="h-10">
          Check
        </Button>
      </div>
      {problem && (
        <p id="pull-problem" role="alert" className="mt-2 text-[13px] text-failed">
          {problem}
        </p>
      )}
    </form>
  )
}

// Khule pull requests ki list, taaki link dhoondhne GitHub na jaana pade. List na aaye toh error
// nahi dikhata: upar wala box phir bhi kaam karta hai, bas GitHub ka link de deta hai.
function OpenPulls({ repo, onCheck }: { repo: RepositoryDetail; onCheck: (number: number) => void }) {
  const pulls = usePulls(repo.id)
  return (
    <section aria-label="Open pull requests" className="border-t border-line pt-5">
      <SectionTitle>Open now</SectionTitle>
      {pulls.isPending && (
        <p role="status" className="flex items-center gap-2 text-[13px] text-ink-muted">
          <Spinner className="size-3.5" /> Asking GitHub
        </p>
      )}
      {pulls.data?.length === 0 && (
        <p className="text-[13px] text-ink-muted">
          None are open. A merged or closed one works too: paste its link above.
        </p>
      )}
      {pulls.data && pulls.data.length > 0 && (
        <ul className="-mx-2">
          {pulls.data.map((pull) => (
            <li key={pull.number}>
              <button
                type="button"
                onClick={() => onCheck(pull.number)}
                className="w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-raised"
              >
                <span className="line-clamp-2 text-[13.5px] break-words">{pull.title}</span>
                <span className="text-[12px] text-ink-faint">
                  #{pull.number} by {pull.author}, {relativeTime(pull.created_at)}
                  {pull.draft && ', draft'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pulls.isError && (
        <a
          href={`${repo.html_url}/pulls`}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 text-[13px] underline"
        >
          Find one on GitHub
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      )}
    </section>
  )
}

// Tests ki list aur unhe copy karne ka button, taaki seedha test command ke aage paste kar sako.
function TestsToRerun({ repo, tests }: { repo: RepositoryDetail; tests: string[] }) {
  const [copied, setCopied] = useState(false)

  // Saare test paths ek line mein clipboard pe daalta hai. Browser mana kare toh chup rehta hai,
  // kyunki list saamne hi hai.
  async function copy() {
    try {
      await navigator.clipboard.writeText(tests.join(' '))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The browser refused clipboard access; the paths are listed below.
    }
  }

  return (
    <section aria-label="Tests to rerun" className="border-t border-line pt-5">
      <SectionTitle
        aside={
          tests.length > 0 && (
            <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1.5 hover:text-ink">
              {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy paths'}
            </button>
          )
        }
      >
        Tests to rerun
      </SectionTitle>
      {tests.length === 0 ? (
        <p className="text-[13px] text-ink-muted">
          No test imports the changed files, so a mistake here could go unnoticed.
        </p>
      ) : (
        <Folded items={tests}>
          {(shown) => (
            <ul className="space-y-1.5 text-[13px]">
              {shown.map((path) => (
                <li key={path}>
                  <Link to={fileLink(repo.id, path)} className="hover:underline">
                    <PathLabel path={path} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Folded>
      )}
    </section>
  )
}

// Badli hui files ki list, kitni lines judi aur hati ke saath. Jo file map pe nahi hai uska kaaran
// bhi likhta hai (nayi file, ya aisi file jiske imports Gitlas nahi padhta).
function ChangedFiles({ repo, graph, pull }: { repo: RepositoryDetail; graph: FileGraph; pull: PullRequest }) {
  // Map pe na hone ka kaaran, ya map pe ho toh kya hua uske saath (hatayi gayi, naam badla).
  function remark(file: PullFile): string | null {
    if (file.status === 'removed') return 'deleted'
    if (file.status === 'renamed') return `was ${file.previous_path}`
    if (nameOnMap(graph, file)) return null
    return file.status === 'added' ? 'new, so nothing imports it yet' : 'not on the map'
  }
  const left = pull.changed_files - pull.files.length

  return (
    <section aria-label="Changed files" className="border-t border-line pt-5">
      <SectionTitle
        aside={
          <span className="tabular-nums">
            +{formatNumber(pull.additions)} −{formatNumber(pull.deletions)}
          </span>
        }
      >
        Changed files
      </SectionTitle>
      <Folded items={pull.files}>
        {(shown) => (
          <ul className="space-y-1.5 text-[13px]">
            {shown.map((file) => {
              const name = nameOnMap(graph, file)
              const note = remark(file)
              return (
                <li key={file.path} className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1">
                    {name ? (
                      <Link to={fileLink(repo.id, name)} className="hover:underline">
                        <PathLabel path={file.path} />
                      </Link>
                    ) : (
                      <PathLabel path={file.path} />
                    )}
                    {note && <span className="block text-[12px] break-all text-ink-faint">{note}</span>}
                  </span>
                  <span className="text-[12px] whitespace-nowrap text-ink-faint tabular-nums">
                    +{file.additions} −{file.deletions}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Folded>
      {left > 0 && (
        <p className="mt-2 text-[12px] text-ink-faint">
          {formatNumber(left)} more files are not listed or counted.
        </p>
      )}
    </section>
  )
}

// Ek pull request ka nateeja: kya hai, kitna door tak asar, chhoot gaye imports ki chetavani, tests,
// aur poori lists.
function PullDetails({
  repo,
  graph,
  pull,
  check,
  onOpen,
}: {
  repo: RepositoryDetail
  graph: FileGraph
  pull: PullRequest
  check: PullCheck
  onOpen: (path: string) => void
}) {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-[13px] text-ink-muted">
          <span className={`font-medium capitalize ${STATES[pull.state]}`}>{pull.state}</span> #{pull.number} by{' '}
          {pull.author}
        </p>
        <h2 className="mt-1 text-[17px] leading-snug break-words">{pull.title}</h2>
        <a
          href={pull.html_url}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink"
        >
          Read it on GitHub
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>

      <p className="text-[15px] leading-relaxed">
        {check.onMap.length === 0 ? (
          'None of its files are on the map, so no code Gitlas can follow depends on them.'
        ) : (
          <>
            It changes{' '}
            <strong className="font-semibold">
              {formatNumber(pull.changed_files)} {pull.changed_files === 1 ? 'file' : 'files'}
            </strong>{' '}
            and could reach{' '}
            <strong className="font-semibold">
              {check.reached.length === 0 ? 'no others' : `${formatNumber(check.reached.length)} more`}
            </strong>
            .
          </>
        )}
      </p>

      {check.leftBehind.map((file) => (
        <div key={file.path} className="flex gap-2.5 rounded-lg border border-warning/35 bg-warning/6 px-3 py-2.5 text-[13px]">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 break-words">
            <span className="font-mono">{file.path}</span> is deleted or moved, but{' '}
            {file.importers.length === 1 ? 'a file' : `${file.importers.length} files`} this pull request
            doesn&apos;t touch still {file.importers.length === 1 ? 'imports' : 'import'} it:{' '}
            <span className="font-mono">{file.importers.slice(0, 3).join(', ')}</span>
            {file.importers.length > 3 && ' and others'}.
          </p>
        </div>
      ))}

      {check.onMap.length > 0 && <TestsToRerun repo={repo} tests={check.tests} />}
      <ChangedFiles repo={repo} graph={graph} pull={pull} />
      {check.reached.length > 0 && (
        <section aria-label="Could reach" className="border-t border-line pt-5">
          <SectionTitle aside={formatNumber(check.reached.length)}>Could reach</SectionTitle>
          <Folded items={check.reached}>
            {(shown) => <ReachList items={shown} onOpen={onOpen} graph={graph} />}
          </Folded>
        </section>
      )}
      <p className="text-[12px] text-ink-faint">
        Measured on the imports at commit {shortSha(repo.commit_sha)}, the one Gitlas indexed. A pull request
        made long before or after it can differ. A file that is reached is one to check, not one that breaks.
      </p>
    </div>
  )
}

// Index ho chuke repo ka page: left mein pull request chunna aur uska nateeja, right mein map.
// Number URL (?number=) mein rehta hai, taaki link kisi ko bhej sako.
function PullsReady({ repo }: { repo: RepositoryDetail }) {
  const graphQuery = useGraph(repo.id, repo.commit_sha)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { box, full, toggle } = useFullScreen()
  const number = Number(params.get('number')) || null
  const pull = usePull(repo.id, number)
  const graph = useMemo(() => (graphQuery.data ? buildGraph(graphQuery.data.files) : null), [graphQuery.data])
  const check = useMemo(() => (graph && pull.data ? checkPull(graph, pull.data.files) : null), [graph, pull.data])
  const lit = check && check.onMap.length > 0 ? check.onMap : null
  const plan = useMemo(() => {
    if (!graph) return null
    return lit ? planChanges(graph, lit) : planOverview(graph)
  }, [graph, lit])

  // Map ya list ki file pe click: usi file ka Impact view kholta hai.
  const open = (path: string) =>
    void navigate(`${repoPath(repo.id, 'map')}?${new URLSearchParams({ path, view: 'impact' })}`)

  if (graphQuery.isPending) return <PageLoader label="Loading the map" />
  if (graphQuery.isError) {
    return (
      <div className="p-6">
        <ErrorNotice error={graphQuery.error} onRetry={() => void graphQuery.refetch()} />
      </div>
    )
  }
  if (!graph || !plan || graph.files.size === 0) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <EmptyState title="Nothing to check against">
          Pull requests are checked by following imports in Python, JavaScript and TypeScript files, and this
          repository has none of those indexed.
        </EmptyState>
      </div>
    )
  }

  return (
    <div className="lg:grid lg:h-[calc(100dvh-3rem)] lg:grid-cols-[24rem_minmax(0,1fr)]">
      <div className="space-y-6 px-5 py-6 lg:overflow-y-auto lg:border-r lg:border-line">
        <div>
          <h1 className="flex items-center gap-2 text-xl">
            <GitPullRequest className="size-5 text-accent" aria-hidden="true" />
            Check a pull request
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            See what its changes could reach, and which tests to rerun, before you merge.
          </p>
        </div>
        <PullForm fullName={repo.full_name} onCheck={(next) => setParams({ number: String(next) })} />
        {number && (
          <button type="button" onClick={() => setParams({})} className="text-[13px] text-ink-muted underline hover:text-ink">
            Choose another pull request
          </button>
        )}
        {!number && <OpenPulls repo={repo} onCheck={(next) => setParams({ number: String(next) })} />}
        {number && pull.isPending && <PageLoader label={`Reading #${number}`} />}
        {number && pull.isError && <ErrorNotice error={pull.error} onRetry={() => void pull.refetch()} />}
        {pull.data && check && (
          <PullDetails repo={repo} graph={graph} pull={pull.data} check={check} onOpen={open} />
        )}
      </div>
      <div
        ref={box}
        className={full ? 'fixed inset-0 z-50 flex bg-canvas' : 'flex h-[32rem] min-w-0 flex-col border-t border-line lg:h-auto lg:border-t-0'}
      >
        <MapCanvas
          key={lit ? number : 'overview'}
          plan={plan}
          graph={graph}
          selected={null}
          changed={lit ?? undefined}
          view="impact"
          onOpen={open}
          wheelPans
          full={full}
          onFull={toggle}
          className="min-h-0 flex-1"
        />
      </div>
    </div>
  )
}

// Pull requests tab ka entry: repo ready ho toh page, warna NotReady (progress ya error).
export function PullRequests() {
  const repo = useRepo()
  return repo.status === 'ready' ? <PullsReady repo={repo} /> : <NotReady repo={repo} />
}
