/** A repository's home: indexing status, the guide, and insights. */
import { RefreshCw, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { Guide } from '../../components/Guide'
import { Insights } from '../../components/Insights'
import { Button, ErrorNotice, Notice, ProgressBar, Spinner } from '../../components/ui'
import { formatNumber, relativeTime } from '../../lib/format'
import { useDeleteRepository, useReindex } from '../../lib/queries'
import { STAGES, indexingProgress, isWorking, useRepo } from '../../lib/repo'
import type { Repository } from '../../lib/types'

// Indexing ke time har stage ki list (ho gaya, chal raha, baaki) progress bar ke saath, aur
// processing/embedding mein files ya chunks ki ginti. Batata hai ki page chhod sakte ho, kaam
// server pe chalta rahega.
function IndexingProgress({ repo }: { repo: Repository }) {
  const current = STAGES.findIndex((stage) => stage.id === repo.stage)
  return (
    <section className="rounded-lg border border-hairline bg-slate/50 px-5 py-5">
      <h2 className="text-[15px]">Indexing {repo.full_name}</h2>
      <div className="mt-4 max-w-xl">
        <ProgressBar value={indexingProgress(repo)} label={`Indexing ${repo.full_name}`} />
      </div>
      <ol className="mt-5 space-y-2 text-sm">
        {STAGES.map((stage, index) => {
          const state = index < current ? 'done' : index === current ? 'now' : 'later'
          return (
            <li
              key={stage.id}
              className={`flex items-center gap-3 ${
                state === 'later' ? 'text-mist-faint' : state === 'now' ? 'text-mist' : 'text-mist-muted'
              }`}
            >
              <span className="grid w-4 place-items-center">
                {state === 'now' ? (
                  <Spinner className="size-3.5 text-working" />
                ) : (
                  <span
                    className={`size-1.5 rounded-full ${state === 'done' ? 'bg-ready' : 'bg-hairline-strong'}`}
                  />
                )}
              </span>
              {stage.label}
              {stage.id === 'processing' && state !== 'later' && repo.files_total > 0 && (
                <span className="text-mist-faint tabular-nums">
                  {formatNumber(repo.files_indexed)} of {formatNumber(repo.files_total)} files
                </span>
              )}
              {stage.id === 'embedding' && state === 'now' && repo.chunks_total > 0 && (
                <span className="text-mist-faint tabular-nums">
                  {formatNumber(repo.chunks_embedded)} of {formatNumber(repo.chunks_total)} chunks
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <p className="mt-5 text-[13px] text-mist-faint">
        You can leave this page; indexing keeps going on the server.
      </p>
    </section>
  )
}

// Repo delete karne ka button do-step mein: pehle click pe confirm poochta hai (conversations aur
// notes bhi jayenge), confirm pe delete karke dashboard pe le jaata hai. Indexing chalte waqt band
// rehta hai.
function DeleteButton({ repo }: { repo: Repository }) {
  const [confirming, setConfirming] = useState(false)
  const remove = useDeleteRepository()
  const navigate = useNavigate()

  if (!confirming) {
    return (
      <Button variant="ghost" onClick={() => setConfirming(true)} disabled={isWorking(repo)}>
        <Trash2 className="size-4" aria-hidden="true" />
        Delete
      </Button>
    )
  }
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className="text-mist-muted">Delete it with its conversations and notes?</span>
      <Button
        variant="danger"
        disabled={remove.isPending}
        onClick={() => remove.mutate(repo.id, { onSuccess: () => navigate('/repos') })}
      >
        {remove.isPending && <Spinner />}
        Delete repository
      </Button>
      <Button variant="ghost" onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </span>
  )
}

// Repo ka home page: naam, stars, files, re-index aur delete; indexing chal rahi ho toh progress,
// fail hui ho toh error aur "Try again", aur ready ho toh guide aur insights.
export function Overview() {
  const repo = useRepo()
  const reindex = useReindex(repo.id)
  const working = isWorking(repo)

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl">
            <span className="text-mist-muted">{repo.owner}/</span>
            {repo.name}
          </h1>
          {repo.description && <p className="mt-1.5 max-w-3xl text-mist-muted">{repo.description}</p>}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-mist-faint">
            <span className="inline-flex items-center gap-1">
              <Star className="size-3.5" aria-hidden="true" />
              {formatNumber(repo.stars)}
            </span>
            {repo.status === 'ready' && (
              <span>
                {formatNumber(repo.files_indexed)} files, {formatNumber(repo.chunks_total)} chunks
              </span>
            )}
            {repo.indexed_at && <span>Indexed {relativeTime(repo.indexed_at)}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => reindex.mutate()} disabled={working || reindex.isPending}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Re-index
          </Button>
          <DeleteButton repo={repo} />
        </div>
      </div>

      <div className="mt-8 space-y-4">
        {reindex.isError && <ErrorNotice error={reindex.error} />}
        {working && <IndexingProgress repo={repo} />}
        {repo.status === 'failed' && (
          <Notice
            tone="error"
            action={
              <Button onClick={() => reindex.mutate()} disabled={reindex.isPending} className="h-8">
                Try again
              </Button>
            }
          >
            <p className="font-medium">Indexing failed</p>
            <p className="mt-0.5 text-mist-muted">{repo.error}</p>
          </Notice>
        )}
        {repo.status === 'ready' && repo.warning && <Notice tone="warning">{repo.warning}</Notice>}
      </div>

      {repo.status === 'ready' && (
        <div className="mt-8 grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <Guide repo={repo} />
          {repo.insights && (
            <aside className="xl:border-l xl:border-hairline xl:pl-8">
              <Insights repoId={repo.id} insights={repo.insights} />
            </aside>
          )}
        </div>
      )}
    </div>
  )
}
