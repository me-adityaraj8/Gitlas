/**
 * A repository's wiki tab: write the wiki, watch its pages arrive, read it, and
 * share it with a public link. The reading itself is done by WikiView.
 */
import {
  BookOpenText,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'

import { NotReady } from '../../components/NotReady'
import {
  Button,
  EmptyState,
  ErrorNotice,
  Notice,
  PageLoader,
  ProgressBar,
  Spinner,
} from '../../components/ui'
import { WikiView } from '../../components/WikiView'
import { buttonClass } from '../../lib/styles'
import { relativeTime, shortSha } from '../../lib/format'
import { useHealth, useRepoWiki, useShareWiki, useWriteWiki } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { repoPath } from '../../lib/repoPages'
import type { RepositoryDetail, Wiki as WikiData } from '../../lib/types'
import { isWriting, publicWikiPath, writtenPages } from '../../lib/wiki'

// Public wiki ka poora link clipboard mein copy karta hai aur 2 second "Copied" dikhata hai.
function CopyLinkButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false)

  // Path se poora URL banake clipboard mein likhta hai. Browser mana kare toh chup rehta hai,
  // kyunki paas wala "Public page" link phir bhi kaam karta hai.
  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2_000)
    } catch {
      // The browser refused clipboard access; the link next to this button still works.
    }
  }

  return (
    <Button onClick={() => void copy()} className="h-8">
      {copied ? (
        <Check className="size-3.5 text-ready" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  )
}

// Wiki kaun padh sakta hai: private ho toh "Share", share ki hui ho toh link copy, public page aur
// wapas private karne ka button. Shuru mein har wiki private hoti hai.
function Sharing({ wiki, repoId }: { wiki: WikiData; repoId: number }) {
  const share = useShareWiki(repoId)
  const publicPath = publicWikiPath(wiki.repository.owner, wiki.repository.name)
  const Icon = wiki.shared ? Globe : Lock
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg border border-line bg-panel px-4 py-3">
        <p className="flex items-center gap-2.5 text-[14px]" role="status">
          <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
          {wiki.shared
            ? 'Shared. Anyone with the link can read this wiki.'
            : 'Private. Only you can read this wiki.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {wiki.shared && (
            <>
              <CopyLinkButton path={publicPath} />
              <Link
                to={publicPath}
                target="_blank"
                rel="noreferrer"
                className={buttonClass('ghost', 'h-8 px-2.5')}
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                Public page
              </Link>
            </>
          )}
          <Button
            onClick={() => share.mutate(!wiki.shared)}
            disabled={share.isPending}
            className="h-8"
          >
            {wiki.shared ? (
              <Lock className="size-3.5" aria-hidden="true" />
            ) : (
              <Globe className="size-3.5" aria-hidden="true" />
            )}
            {wiki.shared ? 'Make private' : 'Share'}
          </Button>
        </div>
      </div>
      {share.isError && <ErrorNotice error={share.error} />}
    </div>
  )
}

// Wiki likhte waqt ka status: queued, planning ya "X of Y pages done", progress bar ke saath.
// Batata hai ki page chhod sakte ho.
function WritingProgress({ wiki }: { wiki: WikiData }) {
  const total = wiki.pages.length
  const written = writtenPages(wiki)
  const planning = wiki.status !== 'writing'
  const value = planning ? 0.04 : 0.08 + 0.92 * (written / Math.max(total, 1))
  return (
    <Notice>
      <span className="inline-flex items-center gap-2 text-ink">
        <Spinner />
        {wiki.status === 'queued' && 'Waiting to start writing the wiki.'}
        {wiki.status === 'planning' && 'Reading the repository and planning the pages.'}
        {wiki.status === 'writing' && `Writing the pages: ${written} of ${total} done.`}
      </span>
      <div className="mt-2.5 max-w-md">
        <ProgressBar value={value} label="Writing the wiki" />
      </div>
      <p className="mt-2">Pages appear as soon as they&apos;re written. You can leave this page.</p>
    </Notice>
  )
}

// Repo ke Wiki tab ka asli kaam: wiki na ho toh "Write the wiki", likhi ja rahi ho toh progress,
// fail ho toh error, aur ready ho toh commit/model ki jaankari, sharing, missing pages dobara
// likhna, aur neeche WikiView.
function WikiReady({ repo }: { repo: RepositoryDetail }) {
  const { slug } = useParams()
  const wiki = useRepoWiki(repo.id)
  const write = useWriteWiki(repo.id)
  const health = useHealth()
  const modelOff = health.data?.assistant === false

  if (wiki.isPending) return <PageLoader label="Loading the wiki" />
  if (wiki.isError) {
    return <ErrorNotice error={wiki.error} onRetry={() => void wiki.refetch()} />
  }

  if (!wiki.data) {
    return (
      <EmptyState
        icon={<BookOpenText className="size-5" aria-hidden="true" />}
        title="No wiki yet"
        action={
          <Button
            variant="primary"
            disabled={modelOff || write.isPending}
            onClick={() => write.mutate()}
          >
            {write.isPending ? <Spinner /> : <Sparkles className="size-4" aria-hidden="true" />}
            Write the wiki
          </Button>
        }
      >
        <p>
          A set of linked pages that explain {repo.full_name}: what it does and how its parts
          fit together, each page citing the files and lines it describes. Pages appear as
          they&apos;re written. Only you can read the wiki until you share it.
        </p>
        {modelOff && (
          <p className="mt-2 text-failed">
            Writing is off because the server has no AI model key.
          </p>
        )}
        {write.isError && <ErrorNotice error={write.error} className="mt-3" />}
      </EmptyState>
    )
  }

  const current = wiki.data
  const written = writtenPages(current)
  const missing = current.pages.length - written
  const canRewrite = current.status === 'failed' || current.outdated || missing > 0
  // At the same commit the server keeps the finished pages and writes only the missing ones.
  let rewriteLabel = 'Write it again'
  if (current.outdated) rewriteLabel = 'Rewrite for the new commit'
  else if (written > 0) rewriteLabel = missing === 1 ? 'Write the missing page' : 'Write the missing pages'
  const rewrite = (
    <Button
      onClick={() => write.mutate()}
      disabled={modelOff || write.isPending}
      className="h-8"
    >
      <RefreshCw className="size-3.5" aria-hidden="true" />
      {rewriteLabel}
    </Button>
  )

  return (
    <>
      <div className="mb-6 space-y-3">
        {isWriting(current) && <WritingProgress wiki={current} />}
        {current.status !== 'failed' && <Sharing wiki={current} repoId={repo.id} />}

        {current.status === 'failed' && (
          <Notice tone="error" action={rewrite}>
            {current.error ?? 'The wiki couldn’t be written.'}
          </Notice>
        )}

        {current.status === 'ready' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-ink-faint">
              Written for commit <span className="font-mono">{shortSha(current.commit_sha)}</span>
              {current.finished_at && <> {relativeTime(current.finished_at)}</>}
              {current.model && <> by {current.model}</>}
            </p>
            {canRewrite && rewrite}
          </div>
        )}

        {current.status === 'ready' && current.outdated && (
          <Notice tone="warning">
            The repository was re-indexed at a newer commit, so some references may have moved.
          </Notice>
        )}
        {current.status === 'ready' && missing > 0 && (
          <Notice tone="warning">
            {missing === 1 ? 'One page' : `${missing} pages`} couldn&apos;t be written. {current.error}
          </Notice>
        )}
        {canRewrite && modelOff && (
          <p className="text-[13px] text-failed">
            Writing is off because the server has no AI model key.
          </p>
        )}
        {write.isError && <ErrorNotice error={write.error} />}
      </div>

      <WikiView wiki={current} slug={slug} base={repoPath(repo.id, 'wiki')} repoId={repo.id} />
    </>
  )
}

// Wiki tab ka entry: repo ready ho toh WikiReady, warna NotReady.
export function Wiki() {
  const repo = useRepo()
  if (repo.status !== 'ready') return <NotReady repo={repo} />
  return (
    <div className="px-6 py-8 lg:px-10">
      <WikiReady repo={repo} />
    </div>
  )
}
