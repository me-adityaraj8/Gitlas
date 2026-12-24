/**
 * Open issues for newcomers, ranked by how much code depends on the files each one
 * is probably about. Drawn as a shore: the shallow end is safe to start in, and the
 * seabed drops as more depends on the files.
 */
import { ExternalLink, MessageSquareText } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router'

import { NotReady } from '../../components/NotReady'
import { ErrorNotice, PageHeader, PageLoader, PathLabel, SectionTitle } from '../../components/ui'
import { rankIssues, safeStarts } from '../../lib/firstIssues'
import type { Depth, RankedIssue } from '../../lib/firstIssues'
import { formatNumber, relativeTime } from '../../lib/format'
import { buildGraph } from '../../lib/graph'
import type { FileGraph } from '../../lib/graph'
import { useFirstIssues, useGraph } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { repoPath } from '../../lib/repoPages'
import type { RepositoryDetail } from '../../lib/types'

const ZONES: { id: Depth; title: string; about: string }[] = [
  { id: 'shallow', title: 'Shallow water', about: 'Little depends on these files. Start here.' },
  { id: 'open', title: 'Open water', about: 'Some code depends on these files. Run the tests before you push.' },
  { id: 'deep', title: 'Deep water', about: 'Much of the repository depends on these files. Go with a guide.' },
]

// Kisi file ka Impact view, taaki dekh sako ki use badalne se kya kya hilega.
function impactLink(repo: RepositoryDetail, path: string): string {
  return `${repoPath(repo.id, 'map')}?${new URLSearchParams({ path, view: 'impact' })}`
}

// Issue ki gehraai 0 (kinaara) se 1 (sabse gehra) tak. Log isliye ki 3 aur 10 files ka farak bhi
// dikhe, warna ek 500 wala issue baaki sabko kinaare pe chipka deta.
function depthShare(reach: number, files: number): number {
  return Math.log1p(reach) / Math.log1p(Math.max(files, 1))
}

// Samundar ke kinaare ka cross-section: left mein kinaara, right mein gehra paani, aur har issue
// seabed pe apni gehraai pe. Click karne se neeche us issue pe le jaata hai. Yahi jaankari neeche
// list mein poori hai, isliye screen reader ke liye yeh chhupa hua hai.
function Shore({ issues, files }: { issues: RankedIssue[]; files: number }) {
  const points = issues.map((issue, index) => ({
    number: issue.number,
    x: 12 + ((index + 0.5) / issues.length) * 84,
    y: 24 + depthShare(issue.reach ?? 0, files) * 58,
  }))
  const bed = `M0 10 L6 16 ${points.map((point) => `L${point.x} ${point.y}`).join(' ')} L100 ${points.at(-1)!.y + 4}`

  return (
    <div className="relative mt-8 h-56 overflow-hidden rounded-xl border border-line-strong bg-(--sea)" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path d={`${bed} V100 H0 Z`} fill="var(--color-panel)" />
        {[0, 9, 18].map((drop) => (
          <path
            key={drop}
            d={bed}
            transform={`translate(0 ${drop})`}
            fill="none"
            stroke={drop === 0 ? 'var(--color-ink-muted)' : 'var(--color-contour)'}
            strokeWidth={drop === 0 ? 1.5 : 1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path d="M2 12 H100" stroke="var(--color-water)" strokeDasharray="5 4" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map((point) => (
        <a
          key={point.number}
          href={`#issue-${point.number}`}
          tabIndex={-1}
          title={`#${point.number}`}
          className="group absolute flex -translate-x-1/2 -translate-y-full flex-col items-center"
          style={{ left: `${point.x}%`, top: `${point.y}%` }}
        >
          <span
            className={`rounded-md border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[11.5px] group-hover:border-accent group-hover:text-accent ${
              issues.length > 8 ? 'hidden group-hover:block' : ''
            }`}
          >
            #{point.number}
          </span>
          <span className="h-3 w-px bg-ink-muted" />
          <span className="-mb-1.5 size-3 rounded-full border-2 border-panel bg-accent" />
        </a>
      ))}
    </div>
  )
}

// Tests ke baare mein ek line: badlaav ke baad galti pakdi jaayegi ya nahi. File khud hi test ho toh
// "koi test nahi" kehna galat hota.
function testNote(graph: FileGraph, issue: RankedIssue): string {
  const one = issue.files.length === 1
  if (issue.tests > 0) {
    const tests = `${formatNumber(issue.tests)} ${issue.tests === 1 ? 'test reaches' : 'tests reach'}`
    return `${tests} ${one ? 'it' : 'them'}, so a mistake is likely to show.`
  }
  if (issue.files.some((file) => graph.files.get(file.path)?.role === 'tests')) {
    return 'It is about a test, so running that test checks your work.'
  }
  return `No test reaches ${one ? 'this file' : 'these files'} yet, so adding one is part of the job.`
}

// Ek issue: left mein kitni files tak asar (chart pe likhi gehraai jaisa), right mein title, kis file
// mein kaam hoga aur kyun, aur tests hain ya nahi.
function IssueRow({ repo, graph, issue }: { repo: RepositoryDetail; graph: FileGraph; issue: RankedIssue }) {
  return (
    <li id={`issue-${issue.number}`} className="flex scroll-mt-20 gap-5 border-t border-line py-5 target:bg-accent/5 max-sm:flex-col max-sm:gap-2">
      <p className="w-24 shrink-0 text-[12px] leading-snug text-ink-faint max-sm:w-auto">
        {issue.reach === null ? (
          'Depth unknown'
        ) : (
          <>
            <span className="block text-2xl font-semibold text-ink tabular-nums max-sm:inline max-sm:text-lg">
              {formatNumber(issue.reach)}
            </span>{' '}
            {issue.reach === 1 ? 'file depends' : 'files depend'} on it
          </>
        )}
      </p>
      <div className="min-w-0 flex-1">
        <a href={issue.html_url} target="_blank" rel="noreferrer noopener" className="font-medium break-words hover:underline">
          {issue.title}
          <ExternalLink className="ml-1.5 inline size-3.5 text-ink-faint" aria-label="(opens GitHub)" />
        </a>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[13px] text-ink-muted">
          <span>
            #{issue.number} by {issue.author}, {relativeTime(issue.created_at)}
          </span>
          {issue.comments > 0 && (
            <span className="inline-flex items-center gap-1">
              <MessageSquareText className="size-3.5" aria-hidden="true" />
              {issue.comments} {issue.comments === 1 ? 'comment' : 'comments'}
            </span>
          )}
        </p>
        {issue.files.length === 0 ? (
          <p className="mt-3 text-[13px] text-ink-muted">Nothing in it points to a file, so read it first.</p>
        ) : (
          <ul className="mt-3 space-y-1.5 text-[13px]">
            {issue.files.map((file) => (
              <li key={file.path}>
                <Link to={impactLink(repo, file.path)} className="hover:underline">
                  <PathLabel path={file.path} />
                </Link>{' '}
                <span className="text-ink-faint">{file.reason}</span>
              </li>
            ))}
          </ul>
        )}
        {issue.reach !== null && (
          <p className="mt-2 text-[13px] text-ink-muted">{testNote(graph, issue)}</p>
        )}
      </div>
    </li>
  )
}

// Koi beginner issue na ho (ya GitHub jawab na de) tab: aisi files jinme pehla chhota badlaav karna
// surakshit hai. Page kabhi khaali haath nahi bhejta.
function SafeStarts({ repo, graph }: { repo: RepositoryDetail; graph: FileGraph }) {
  const starts = useMemo(() => safeStarts(graph), [graph])
  if (starts.length === 0) return null
  return (
    <section aria-label="Files that are safe to start with" className="mt-10">
      <SectionTitle>Files that are safe to start with</SectionTitle>
      <p className="-mt-1 max-w-prose text-sm text-ink-muted">
        A test imports each of these, and little else depends on them. Good for a first fix of your own: a
        clearer error, a missing test, a typo in the docs.
      </p>
      <ul className="mt-4">
        {starts.map((file) => (
          <li key={file.path} className="flex flex-wrap items-baseline justify-between gap-x-6 border-t border-line py-3 text-sm">
            <Link to={impactLink(repo, file.path)} className="hover:underline">
              <PathLabel path={file.path} />
            </Link>
            <span className="text-[13px] text-ink-faint">
              {formatNumber(file.reach)} {file.reach === 1 ? 'file depends' : 'files depend'} on it,{' '}
              {file.tests} {file.tests === 1 ? 'test imports' : 'tests import'} it
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Issues aa jaane ke baad ka hissa: kinaare ka chitra, phir gehraai ke hisaab se lists. Beginner
// wale na hon toh pehle hi bata deta hai ki yeh "help wanted" hain.
function IssueList({
  repo,
  graph,
  issues,
  forBeginners,
}: {
  repo: RepositoryDetail
  graph: FileGraph
  issues: RankedIssue[]
  forBeginners: boolean
}) {
  const placed = issues.filter((issue) => issue.depth !== null)
  const unknown = issues.filter((issue) => issue.depth === null)
  return (
    <>
      {!forBeginners && (
        <p className="mt-6 max-w-prose text-sm">
          {repo.full_name} has no open issue marked for beginners. These ask for help, so expect some to be hard.
        </p>
      )}
      {placed.length > 0 && <Shore issues={placed} files={graph.files.size} />}
      {ZONES.map((zone) => {
        const inside = placed.filter((issue) => issue.depth === zone.id)
        if (inside.length === 0) return null
        return (
          <section key={zone.id} aria-label={zone.title} className="mt-10">
            <h2 className="text-lg">{zone.title}</h2>
            <p className="mt-0.5 mb-4 text-sm text-ink-muted">{zone.about}</p>
            <ul>
              {inside.map((issue) => (
                <IssueRow key={issue.number} repo={repo} graph={graph} issue={issue} />
              ))}
            </ul>
          </section>
        )
      })}
      {unknown.length > 0 && (
        <section aria-label="Not measured" className="mt-10">
          <h2 className="text-lg">Not measured</h2>
          <p className="mt-0.5 mb-4 text-sm text-ink-muted">
            Gitlas couldn&apos;t tell how much depends on these: the issue names no file, or one whose imports it
            doesn&apos;t read.
          </p>
          <ul>
            {unknown.map((issue) => (
              <IssueRow key={issue.number} repo={repo} graph={graph} issue={issue} />
            ))}
          </ul>
        </section>
      )}
      <p className="mt-8 max-w-prose text-[13px] text-ink-faint">
        The files are a guess from the words of each issue, and the reason is next to each one. Nobody is assigned to
        these, but read the comments first: someone may already be working on it.
      </p>
    </>
  )
}

// Index ho chuke repo ka First issues page. GitHub jawab na de toh laal error nahi, balki uske apne
// page ka link aur shuru karne layak files dikhate hain.
function FirstIssuesReady({ repo }: { repo: RepositoryDetail }) {
  const graphQuery = useGraph(repo.id, repo.commit_sha)
  const found = useFirstIssues(repo.id)
  const graph = useMemo(() => (graphQuery.data ? buildGraph(graphQuery.data.files) : null), [graphQuery.data])
  const issues = useMemo(() => (graph && found.data ? rankIssues(graph, found.data.issues) : []), [graph, found.data])

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <PageHeader title="First issues">
        Open issues for people new to {repo.name}, from the safest to the riskiest to work on.
      </PageHeader>
      {graphQuery.isError && (
        <ErrorNotice error={graphQuery.error} onRetry={() => void graphQuery.refetch()} className="mt-6" />
      )}
      {!graphQuery.isError && (found.isPending || !graph) && <PageLoader label="Looking for issues" />}
      {graph && found.data && issues.length > 0 && (
        <IssueList repo={repo} graph={graph} issues={issues} forBeginners={found.data.for_beginners} />
      )}
      {graph && !found.isPending && issues.length === 0 && (
        <p className="mt-6 max-w-prose text-sm">
          {found.isError
            ? 'GitHub isn\u2019t sending its issues right now. '
            : `${repo.full_name} has no free issue marked for beginners at the moment. `}
          <a href={`${repo.html_url}/issues`} target="_blank" rel="noreferrer noopener" className="underline">
            See all its issues on GitHub
          </a>
        </p>
      )}
      {graph && !found.isPending && !found.data?.for_beginners && <SafeStarts repo={repo} graph={graph} />}
    </div>
  )
}

// First issues tab ka entry: repo ready ho toh page, warna NotReady (progress ya error).
export function FirstIssues() {
  const repo = useRepo()
  return repo.status === 'ready' ? <FirstIssuesReady repo={repo} /> : <NotReady repo={repo} />
}
