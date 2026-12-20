/** All of the user's repositories, one row each, with live indexing progress. */
import { Plus } from 'lucide-react'
import { Link } from 'react-router'

import { AddRepositoryForm } from '../components/AddRepositoryForm'
import {
  ButtonLink,
  ErrorNotice,
  PageHeader,
  PageLoader,
  ProgressBar,
  StatusDot,
} from '../components/ui'
import { formatNumber, relativeTime } from '../lib/format'
import { useRepositories, useUsage } from '../lib/queries'
import { indexingProgress, isWorking, stageLabel } from '../lib/repo'
import type { Repository } from '../lib/types'

// Dashboard pe ek repo ki row: status dot, naam, description, top 3 languages, aur indexing chal
// rahi ho toh progress bar. Poori row repo ke page ka link hai.
function RepositoryRow({ repo }: { repo: Repository }) {
  const languages = Object.entries(repo.languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name)

  return (
    <Link
      to={`/repos/${repo.id}`}
      className="grid gap-x-8 gap-y-2 px-5 py-4 transition-colors hover:bg-slate sm:grid-cols-[minmax(0,1fr)_auto]"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <StatusDot status={repo.status} />
          <span className="truncate text-[15px]">
            <span className="text-mist-muted">{repo.owner}/</span>
            <span className="font-semibold">{repo.name}</span>
          </span>
        </div>
        <div className="pl-[18px]">
          {repo.description && (
            <p className="mt-1 truncate text-sm text-mist-muted">{repo.description}</p>
          )}
          {isWorking(repo) && (
            <div className="mt-3 max-w-md">
              <ProgressBar value={indexingProgress(repo)} label={`Indexing ${repo.full_name}`} />
              <p className="mt-1.5 text-[13px] text-mist-muted">{stageLabel(repo)}</p>
            </div>
          )}
          {repo.status === 'failed' && <p className="mt-1 text-sm text-failed">{repo.error}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-[18px] text-[13px] text-mist-faint sm:justify-end sm:pl-0">
        {languages.length > 0 && <span>{languages.join(', ')}</span>}
        {repo.status === 'ready' && <span>{formatNumber(repo.files_indexed)} files</span>}
        <span>
          {repo.indexed_at
            ? `Indexed ${relativeTime(repo.indexed_at)}`
            : `Added ${relativeTime(repo.created_at)}`}
        </span>
      </div>
    </Link>
  )
}

// /repos page: user ke saare repos aur aaj ki limits. Koi repo na ho toh seedha add karne ka form
// dikhata hai, taaki naya user turant shuru kar sake.
export function Dashboard() {
  const repos = useRepositories()
  const usage = useUsage()

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader
        title="Repositories"
        actions={
          repos.data && repos.data.length > 0 ? (
            <ButtonLink to="/repos/new" variant="primary">
              <Plus className="size-4" aria-hidden="true" />
              Add repository
            </ButtonLink>
          ) : null
        }
      >
        {usage.data && (
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            <span>
              {usage.data.repositories} of {usage.data.repositories_max} repositories
            </span>
            <span>
              {usage.data.questions_left} of {usage.data.questions_per_day} questions left today
            </span>
          </span>
        )}
      </PageHeader>

      <div className="mt-8">
        {repos.isPending ? (
          <PageLoader label="Loading repositories" />
        ) : repos.isError ? (
          <ErrorNotice error={repos.error} onRetry={() => void repos.refetch()} />
        ) : repos.data.length === 0 ? (
          <div className="max-w-2xl rounded-lg border border-dashed border-hairline-strong px-6 py-7">
            <h2 className="text-lg">Add your first repository</h2>
            <p className="mt-1.5 mb-6 text-[15px] text-mist-muted">
              Gitlas downloads it, splits the code into searchable pieces and builds its
              insights. Small and medium repositories take under a minute.
            </p>
            <AddRepositoryForm autoFocus />
          </div>
        ) : (
          <ul className="divide-y divide-hairline overflow-hidden rounded-lg border border-hairline">
            {repos.data.map((repo) => (
              <li key={repo.id}>
                <RepositoryRow repo={repo} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
