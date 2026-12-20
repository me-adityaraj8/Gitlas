/**
 * Reads a wiki: the numbered list of pages, the page itself, and its headings.
 * The whole wiki is already in memory, so moving between pages needs no request.
 *
 * Used twice: in a repository's Wiki tab (source links open the app's file
 * explorer, so repoId is given) and on the public page at /owner/name (source
 * links open GitHub at the indexed commit).
 *
 * The layout follows the space it gets (container queries, "@3xl:"), not the
 * window: one column when narrow, the page list beside the page from 48rem,
 * and "On this page" on the right from 72rem.
 */
import { ChevronDown, ChevronLeft, ChevronRight, FileCode2, ListTree } from 'lucide-react'
import { memo, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, Navigate } from 'react-router'

import { githubLines, lineRange } from '../lib/format'
import { loadMermaid } from '../lib/mermaid'
import { fileLink } from '../lib/repoPages'
import type { Citation, Wiki, WikiPage } from '../lib/types'
import { findPage, hasDiagrams, neighbours, sourceLabel } from '../lib/wiki'
import { Markdown } from './Markdown'
import { Notice, PathLabel, Spinner } from './ui'

type Heading = { id: string; text: string; level: 2 | 3 }

/** Where source links lead: the app's file explorer (repoId), or GitHub at the commit. */
type Sources = { repoId?: number; htmlUrl: string; commitSha: string }

// Source ka link: app ke andar ho (repoId diya ho) toh file explorer mein, public page pe GitHub pe
// usi commit ki lines pe. Isi se ek hi WikiView dono jagah chal jaata hai.
function SourceLink({
  sources,
  path,
  start,
  end,
  className,
  title,
  children,
}: {
  sources: Sources
  path: string
  start?: number
  end?: number
  className?: string
  title?: string
  children: ReactNode
}) {
  if (sources.repoId !== undefined) {
    return (
      <Link to={fileLink(sources.repoId, path, start, end)} className={className} title={title}>
        {children}
      </Link>
    )
  }
  return (
    <a
      href={githubLines(sources.htmlUrl, sources.commitSha, path, start, end)}
      target="_blank"
      rel="noreferrer noopener"
      className={className}
      title={title}
    >
      {children}
    </a>
  )
}

// Page ka Markdown dikhata hai aur citations ko "index.js:12–40" jaise source links banata hai.
// memo isliye ki wiki likhte waqt har kuch second data aata hai, aur jo page nahi badla use dobara
// render na karna pade.
/**
 * The page's Markdown. Memoized: while a wiki is being written it is fetched
 * again every few seconds, and pages that didn't change shouldn't be redrawn.
 */
const PageBody = memo(function PageBody({
  content,
  citations,
  repoId,
  htmlUrl,
  commitSha,
}: {
  content: string
  citations: Citation[]
  repoId?: number
  htmlUrl: string
  commitSha: string
}) {
  const sources = { repoId, htmlUrl, commitSha }
  return (
    <Markdown
      className="prose-answer prose-wiki"
      citations={citations}
      headingIds
      renderCitation={(citation) => (
        <SourceLink
          sources={sources}
          path={citation.path}
          start={citation.start_line}
          end={citation.end_line}
          className="source-chip"
          title={`${citation.path} ${lineRange(citation.start_line, citation.end_line)}`}
        >
          {sourceLabel(citation.path, citation.start_line, citation.end_line)}
        </SourceLink>
      )}
    >
      {content}
    </Markdown>
  )
})

// Page list mein page ki haalat dikhata hai: likha ja raha ho toh spinner, fail hua ho toh laal
// dot.
function PageMark({ status }: { status: WikiPage['status'] }) {
  if (status === 'pending') {
    return (
      <span className="mt-1 shrink-0 text-mist-faint">
        <Spinner className="size-3" />
        <span className="sr-only">(being written)</span>
      </span>
    )
  }
  if (status === 'failed') {
    return (
      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-failed">
        <span className="sr-only">(not written)</span>
      </span>
    )
  }
  return null
}

// Wiki ke numbered pages ki list (sidebar). Chhoti screen pe ek button ke peeche mud jaati hai,
// badi screen pe saath mein chipki rehti hai.
function PageList({ wiki, current, base }: { wiki: Wiki; current: WikiPage; base: string }) {
  const [open, setOpen] = useState(false) // the list folds away on narrow screens

  return (
    <nav
      aria-label="Wiki pages"
      className="@3xl:sticky @3xl:top-16 @3xl:max-h-[calc(100dvh-5rem)] @3xl:self-start @3xl:overflow-y-auto"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 rounded-md border border-hairline bg-slate px-3 py-2 text-left text-sm @3xl:hidden"
      >
        <ListTree className="size-4 shrink-0 text-mist-faint" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">
          <span className="mr-2 font-mono text-[12px] text-mist-faint">{current.number}</span>
          {current.title}
        </span>
        <ChevronDown
          className={`size-4 shrink-0 text-mist-faint transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <ol className={`${open ? 'mt-2 block' : 'hidden'} space-y-px @3xl:mt-0 @3xl:block`}>
        {wiki.pages.map((page) => {
          const active = page.slug === current.slug
          return (
            <li key={page.slug}>
              <Link
                to={`${base}/${page.slug}`}
                onClick={() => setOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`flex gap-2 rounded-md py-1.5 pr-2 text-[13.5px] leading-snug transition-colors ${
                  page.depth > 0 ? 'pl-5' : 'pl-2'
                } ${
                  active
                    ? 'bg-slate-raised text-mist'
                    : 'text-mist-muted hover:bg-slate hover:text-mist'
                } ${page.depth === 0 && page !== wiki.pages[0] ? 'mt-2' : ''}`}
              >
                <span className="w-7 shrink-0 font-mono text-[12px] leading-[1.6] text-mist-faint tabular-nums">
                  {page.number}
                </span>
                <span className={`min-w-0 flex-1 ${page.depth === 0 ? 'font-medium' : ''}`}>
                  {page.title}
                </span>
                <PageMark status={page.status} />
              </Link>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

// Page ke headings ki list ("On this page"), sirf badi screen pe aur tab jab kam se kam do headings
// hon.
function OnThisPage({ headings }: { headings: Heading[] }) {
  if (headings.length < 2) return <div className="hidden @6xl:block" />
  return (
    <nav
      aria-label="On this page"
      className="hidden @6xl:sticky @6xl:top-16 @6xl:block @6xl:max-h-[calc(100dvh-5rem)] @6xl:self-start @6xl:overflow-y-auto"
    >
      <p className="mb-2 text-[13px] font-medium">On this page</p>
      <ul className="border-l border-hairline text-[13px]">
        {headings.map((heading) => (
          <li key={heading.id}>
            <Link
              to={`#${heading.id}`}
              className={`-ml-px block border-l border-transparent py-1 leading-snug text-mist-muted transition-colors hover:border-mist-faint hover:text-mist ${
                heading.level === 3 ? 'pl-6' : 'pl-3'
              }`}
            >
              {heading.text}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

// Page ke neeche "Previous" aur "Next" page ke links, reading order mein.
function PageNeighbours({
  previous,
  next,
  base,
}: {
  previous?: WikiPage
  next?: WikiPage
  base: string
}) {
  const box =
    'block rounded-lg border border-hairline px-4 py-3 transition-colors hover:border-hairline-strong hover:bg-slate'
  return (
    <nav
      aria-label="Previous and next page"
      className="mt-12 grid gap-3 border-t border-hairline pt-6 @lg:grid-cols-2"
    >
      {previous ? (
        <Link to={`${base}/${previous.slug}`} className={box}>
          <span className="flex items-center gap-1 text-[12px] text-mist-faint">
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            Previous
          </span>
          <span className="mt-0.5 block text-sm">{previous.title}</span>
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link to={`${base}/${next.slug}`} className={`${box} @lg:text-right`}>
          <span className="flex items-center gap-1 text-[12px] text-mist-faint @lg:justify-end">
            Next
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </span>
          <span className="mt-0.5 block text-sm">{next.title}</span>
        </Link>
      )}
    </nav>
  )
}

// Wiki padhne ki poori screen: pages ki list, page ka content (relevant files ke saath), aur
// headings. Poori wiki pehle se memory mein hai, isliye page badalne pe koi request nahi jaati;
// diagram ho toh Mermaid 1 second baad pehle se load hota hai.
export function WikiView({
  wiki,
  slug,
  base,
  repoId,
}: {
  wiki: Wiki
  /** The page in the URL; the first page when missing. */
  slug?: string
  /** The wiki's address, without a page: /repos/3/wiki or /owner/name. */
  base: string
  /** Set in the app: source links then open its file explorer instead of GitHub. */
  repoId?: number
}) {
  const page = findPage(wiki, slug)
  const articleRef = useRef<HTMLElement>(null)
  const [headings, setHeadings] = useState<Heading[]>([])
  const withDiagrams = hasDiagrams(wiki)
  const content = page?.content

  // Diagrams need the Mermaid library: download it while the reader is still reading.
  useEffect(() => {
    if (!withDiagrams) return
    const timer = window.setTimeout(() => void loadMermaid(), 1_000)
    return () => window.clearTimeout(timer)
  }, [withDiagrams])

  // "On this page" lists the headings as they were drawn, with the ids Markdown gave them.
  useEffect(() => {
    const found = articleRef.current?.querySelectorAll<HTMLElement>('h2[id], h3[id]') ?? []
    setHeadings(
      [...found].map((element) => ({
        id: element.id,
        text: element.textContent ?? '',
        level: element.tagName === 'H2' ? 2 : 3,
      })),
    )
  }, [content])

  if (!page) return null // planning: the pages don't exist yet
  if (slug && page.slug !== slug) return <Navigate to={base} replace />

  const [previous, next] = neighbours(wiki, page)
  const sources = { repoId, htmlUrl: wiki.repository.html_url, commitSha: wiki.commit_sha }

  return (
    <div className="@container">
      <div className="grid gap-x-10 gap-y-6 @3xl:grid-cols-[14rem_minmax(0,1fr)] @6xl:grid-cols-[14rem_minmax(0,46rem)_12rem] @6xl:justify-between">
        <PageList wiki={wiki} current={page} base={base} />

        <article ref={articleRef} className="min-w-0 max-w-[46rem]">
          <header>
            <h1 className="text-[1.75rem] leading-tight text-balance">{page.title}</h1>
            {page.summary && <p className="mt-2 text-mist-muted">{page.summary}</p>}
          </header>

          {page.files.length > 0 && (
            <details className="group mt-5 rounded-lg border border-hairline bg-slate/50">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm text-mist-muted transition-colors hover:text-mist [&::-webkit-details-marker]:hidden">
                <FileCode2 className="size-4 shrink-0" aria-hidden="true" />
                Relevant source files
                <span className="text-mist-faint tabular-nums">{page.files.length}</span>
                <ChevronRight
                  className="ml-auto size-4 text-mist-faint transition-transform group-open:rotate-90"
                  aria-hidden="true"
                />
              </summary>
              <ul className="space-y-1.5 border-t border-hairline px-4 py-3 text-[13px]">
                {page.files.map((path) => (
                  <li key={path}>
                    <SourceLink
                      sources={sources}
                      path={path}
                      className="text-mist-muted transition-colors hover:text-mist"
                    >
                      <PathLabel path={path} />
                    </SourceLink>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="mt-7">
            {page.status === 'ready' && (
              <PageBody
                content={page.content}
                citations={page.citations}
                repoId={repoId}
                htmlUrl={wiki.repository.html_url}
                commitSha={wiki.commit_sha}
              />
            )}
            {page.status === 'pending' && (
              <Notice>
                <span className="inline-flex items-center gap-2 text-mist">
                  <Spinner /> This page is being written.
                </span>
                <p className="mt-1">It appears here as soon as it&apos;s done.</p>
              </Notice>
            )}
            {page.status === 'failed' && (
              <Notice tone="warning">
                The model couldn&apos;t write this page.
              </Notice>
            )}
          </div>

          <PageNeighbours previous={previous} next={next} base={base} />
        </article>

        <OnThisPage headings={headings} />
      </div>
    </div>
  )
}
