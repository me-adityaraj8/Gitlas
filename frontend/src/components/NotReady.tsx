/** Shown by pages that need a finished index while a repository is still indexing or failed. */
import { indexingProgress, stageLabel } from '../lib/repo'
import { repoPath } from '../lib/repoPages'
import type { Repository } from '../lib/types'
import { ButtonLink, EmptyState, ProgressBar } from './ui'

// Jin pages ko poora index chahiye, unpe tab dikhta hai jab repo abhi index ho raha ho (progress
// bar ke saath) ya indexing fail ho gayi ho (overview pe jaane ka link).
export function NotReady({ repo }: { repo: Repository }) {
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      {repo.status === 'failed' ? (
        <EmptyState
          title="This repository isn't indexed"
          action={<ButtonLink to={repoPath(repo.id)}>Go to the overview</ButtonLink>}
        >
          The last indexing run failed: {repo.error} Re-index it from the overview to use this page.
        </EmptyState>
      ) : (
        <EmptyState title="Indexing is still running">
          <p>This page opens once {repo.full_name} is indexed.</p>
          <div className="mt-4 max-w-sm">
            <ProgressBar value={indexingProgress(repo)} label={`Indexing ${repo.full_name}`} />
            <p className="mt-2 text-[13px]">{stageLabel(repo)}</p>
          </div>
        </EmptyState>
      )}
    </div>
  )
}
