/**
 * The public wiki at /owner/name (and /owner/name/page-slug), like a docs site:
 * once its owner shares it, anyone can read it, signed in or not. Source links open GitHub at the commit
 * the wiki was written from.
 */
import { ExternalLink, Star } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router'

import { Wordmark } from '../components/Logo'
import { ThemeToggle } from '../components/ThemeToggle'
import { ButtonLink, ErrorNotice, Notice, PageLoader, Spinner } from '../components/ui'
import { WikiView } from '../components/WikiView'
import { ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatNumber, relativeTime, shortSha } from '../lib/format'
import { usePublicWiki } from '../lib/queries'
import type { Wiki } from '../lib/types'
import { findPage, isWriting, publicWikiPath, writtenPages } from '../lib/wiki'

// Public wiki ki upar ki bar: logo, aur signed in ho toh "Your repositories", warna "Sign in".
// Email yahan nahi dikhta.
function PublicHeader() {
  const { user, loading } = useAuth()
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-4 border-b border-line bg-canvas/85 px-4 backdrop-blur">
      <Link to="/" className="shrink-0 rounded-md" aria-label="Gitlas home">
        <Wordmark />
      </Link>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        {!loading &&
          (user ? (
            <ButtonLink to="/repos" variant="ghost">
              Your repositories
            </ButtonLink>
          ) : (
            <ButtonLink to="/sign-in" variant="ghost">
              Sign in
            </ButtonLink>
          ))}
      </div>
    </header>
  )
}

// Wiki ke upar repo ki jaankari: naam, description, stars, kis commit se likhi gayi, kab likhi
// gayi, aur GitHub link.
function RepositoryBar({ wiki }: { wiki: Wiki }) {
  const repo = wiki.repository
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-line pb-6">
      <div className="min-w-0">
        <p className="text-xl font-semibold tracking-tight break-words">
          <span className="font-normal text-ink-muted">{repo.owner} / </span>
          {repo.name}
        </p>
        {repo.description && <p className="mt-1 max-w-2xl text-ink-muted">{repo.description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-faint">
        <span className="inline-flex items-center gap-1.5">
          <Star className="size-3.5" aria-hidden="true" />
          {formatNumber(repo.stars)}
          <span className="sr-only">stars</span>
        </span>
        <span>
          Commit <span className="font-mono">{shortSha(wiki.commit_sha)}</span>
        </span>
        {wiki.finished_at && <span>Written {relativeTime(wiki.finished_at)}</span>}
        <a
          href={repo.html_url}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 transition-colors hover:text-ink"
        >
          View on GitHub
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  )
}

// Wiki na mile tab dikhta hai: ya toh URL GitHub repo jaisa nahi hai, ya us repo ki wiki bani nahi
// ya share nahi hui (server dono mein same jawaab deta hai); doosre case mein "Index owner/name" button deta hai.
function Missing({ owner, name, invalid }: { owner: string; name: string; invalid: boolean }) {
  const githubUrl = `https://github.com/${owner}/${name}`
  return (
    <div className="mx-auto max-w-lg py-16">
      <h1 className="text-2xl">
        {invalid ? 'That isn’t a GitHub repository' : `There’s no shared wiki for ${owner}/${name}`}
      </h1>
      <p className="mt-2 text-ink-muted">
        {invalid
          ? 'Wiki addresses follow GitHub: /owner/name, for example /expressjs/express.'
          : 'Wikis stay private until their owner shares them. If this one is yours, share it from its Wiki tab. Otherwise, index the repository to get your own.'}
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        {!invalid && (
          <ButtonLink
            to={`/repos/new?url=${encodeURIComponent(githubUrl)}`}
            variant="primary"
          >
            Index {owner}/{name}
          </ButtonLink>
        )}
        <ButtonLink to="/">Go to the home page</ButtonLink>
      </div>
    </div>
  )
}

// /owner/name page: bina sign in share ki hui wiki. Loading, error, wiki nahi mili, aur likhi
// ja rahi wiki (progress ke saath) sab states sambhalta hai, aur browser tab ka title page ke naam
// pe rakhta hai.
export function PublicWiki() {
  const { owner = '', repo: name = '', slug } = useParams()
  const wiki = usePublicWiki(owner, name)
  const pageTitle = wiki.data ? findPage(wiki.data, slug)?.title : undefined

  // The browser tab names the page and the repository.
  useEffect(() => {
    const before = document.title
    document.title = pageTitle ? `${pageTitle} - ${owner}/${name}` : `${owner}/${name} wiki`
    return () => {
      document.title = before
    }
  }, [owner, name, pageTitle])

  let content
  if (wiki.isPending) {
    content = <PageLoader label="Loading the wiki" />
  } else if (wiki.isError) {
    const invalid = wiki.error instanceof ApiError && wiki.error.status === 422
    content = invalid ? (
      <Missing owner={owner} name={name} invalid />
    ) : (
      <ErrorNotice error={wiki.error} onRetry={() => void wiki.refetch()} />
    )
  } else if (!wiki.data) {
    content = <Missing owner={owner} name={name} invalid={false} />
  } else {
    const data = wiki.data
    content = (
      <>
        <RepositoryBar wiki={data} />
        {isWriting(data) && (
          <Notice className="mb-6">
            <span className="inline-flex items-center gap-2 text-ink">
              <Spinner />
              {data.pages.length
                ? `This wiki is being written: ${writtenPages(data)} of ${data.pages.length} pages done.`
                : 'This wiki is being written. Its pages are being planned.'}
            </span>
            <p className="mt-1">This page updates by itself.</p>
          </Notice>
        )}
        <WikiView wiki={data} slug={slug} base={publicWikiPath(owner, name)} />
      </>
    )
  }

  return (
    <div className="min-h-dvh">
      <PublicHeader />
      <main className="mx-auto max-w-[90rem] px-5 py-8 sm:px-8">{content}</main>
    </div>
  )
}
