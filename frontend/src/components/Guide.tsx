/** The generated repository guide: a cited tour of the codebase for newcomers. */
import { BookOpen, RefreshCw, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router'

import { shortSha } from '../lib/format'
import { useGenerateGuide, useGuide, useHealth } from '../lib/queries'
import { fileLink } from '../lib/repoPages'
import type { Citation, Repository } from '../lib/types'
import { useElapsed } from '../lib/useElapsed'
import { EvidenceLabel, UsageMeta } from './AnswerMeta'
import { Markdown } from './Markdown'
import { Button, EmptyState, ErrorNotice, Notice, PageLoader, Spinner } from './ui'

// Repo ka onboarding guide dikhata hai, aur na ho toh "Write the guide" button. Likhte waqt timer
// dikhata hai, aur repo naye commit pe re-index ho toh guide ko outdated batake dobara likhne ka
// option deta hai.
export function Guide({ repo }: { repo: Repository }) {
  const guide = useGuide(repo.id)
  const generate = useGenerateGuide(repo.id)
  const health = useHealth()
  const navigate = useNavigate()
  const elapsed = useElapsed(generate.isPending)
  const assistantOff = health.data?.assistant === false

  // Guide ke citation pe click karne pe file explorer mein woh file un lines ke saath kholta hai.
  const openCitation = (citation: Citation) =>
    navigate(fileLink(repo.id, citation.path, citation.start_line, citation.end_line))

  if (guide.isPending) return <PageLoader label="Loading the guide" />
  if (guide.isError) return <ErrorNotice error={guide.error} onRetry={() => void guide.refetch()} />

  if (generate.isPending) {
    return (
      <Notice>
        <span className="inline-flex items-center gap-2 text-mist">
          <Spinner /> Reading the README, manifests and central files, then writing the guide.
        </span>
        <span className="ml-2 tabular-nums">{elapsed} s</span>
        <p className="mt-1">This usually takes under a minute.</p>
      </Notice>
    )
  }

  if (!guide.data) {
    return (
      <EmptyState
        icon={<BookOpen className="size-5" aria-hidden="true" />}
        title="No guide yet"
        action={
          <Button variant="primary" disabled={assistantOff} onClick={() => generate.mutate()}>
            <Sparkles className="size-4" aria-hidden="true" />
            Write the guide
          </Button>
        }
      >
        <p>
          A short tour of {repo.full_name}: what it does, how the code is organized and where to
          start reading, with references to the files. Writing it uses one of today&apos;s questions.
        </p>
        {assistantOff && (
          <p className="mt-2 text-failed">
            The assistant is off because the server has no AI model key.
          </p>
        )}
        {generate.isError && <ErrorNotice error={generate.error} className="mt-3" />}
      </EmptyState>
    )
  }

  const current = guide.data
  return (
    <article>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg">Guide</h2>
        <div className="flex items-center gap-3 text-[13px] text-mist-faint">
          <span>
            Written for commit <span className="font-mono">{shortSha(current.commit_sha)}</span>
          </span>
          {current.outdated && (
            <Button onClick={() => generate.mutate()} disabled={assistantOff} className="h-8">
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Rewrite for the new commit
            </Button>
          )}
        </div>
      </div>
      {current.outdated && (
        <Notice tone="warning" className="mb-4">
          The repository was re-indexed at a newer commit, so some references may have moved.
        </Notice>
      )}
      {generate.isError && <ErrorNotice error={generate.error} className="mb-4" />}
      <Markdown citations={current.citations} onCite={openCitation}>
        {current.content}
      </Markdown>
      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-hairline pt-3 text-[13px]">
        <EvidenceLabel evidence={current.evidence} />
        <UsageMeta
          model={current.model}
          inputTokens={current.input_tokens}
          outputTokens={current.output_tokens}
          latencyMs={current.latency_ms}
        />
      </div>
    </article>
  )
}
