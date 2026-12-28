/** All of the user's repositories, one sheet of the atlas each, with live indexing progress. */
import { Plus } from 'lucide-react'
import { Link } from 'react-router'

import { AddRepositoryForm } from '../components/AddRepositoryForm'
import { ContourArt } from '../components/ContourArt'
import { RepoSheet } from '../components/RepoSheet'
import { ButtonLink, ErrorNotice, PageHeader, PageLoader } from '../components/ui'
import { useRepositories, useUsage } from '../lib/queries'

// Khaali sheet jisme abhi koi repo nahi: yahin form bhar ke naya repo add hota hai. Pehla repo na
// ho ya sirf ek ho tab dikhti hai, taaki page khaali na lage aur agla kadam saamne ho.
function UnchartedSheet({ first }: { first: boolean }) {
  return (
    <section className="relative isolate overflow-hidden rounded-xl border border-dashed border-line-strong bg-sea">
      <ContourArt className="-z-10 opacity-40" />
      <div
        className={`mx-auto grid items-center gap-x-14 gap-y-6 px-6 lg:px-8 ${
          first ? 'max-w-2xl py-16 sm:py-24' : 'py-9 lg:grid-cols-[1fr_1.55fr]'
        }`}
      >
        <div>
          <h2 className={first ? 'text-2xl' : 'text-xl'}>
            {first ? 'Add your first repository' : 'Chart another repository'}
          </h2>
          <p className="mt-2 max-w-prose text-[15px] text-ink-muted">
            {first
              ? 'Gitlas reads its code and draws it as a map you can search, question and explore. Small and medium repositories take under a minute.'
              : 'Your own project, or one you want to understand.'}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-panel p-5">
          <AddRepositoryForm autoFocus={first} />
        </div>
      </div>
    </section>
  )
}

// Grid ki aakhri khaali jagah: click pe naya repo add karne ka page khulta hai.
function NextSheet() {
  return (
    <Link
      to="/repos/new"
      className="relative isolate grid h-full min-h-56 place-items-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-sea text-ink-muted transition-colors hover:border-ink-faint hover:text-ink"
    >
      <ContourArt className="-z-10 opacity-40" />
      <span className="inline-flex items-center gap-2 rounded-md bg-(--map-halo) px-3 py-1.5 text-[15px] font-medium">
        <Plus className="size-4" aria-hidden="true" />
        Chart another repository
      </span>
    </Link>
  )
}

// /repos page: user ke saare repos aur aaj ki limits. Koi repo na ho toh seedha add karne ka form,
// ek ho toh uski badi sheet aur neeche form, zyada hon toh sheets ka grid.
export function Dashboard() {
  const repos = useRepositories()
  const limits = useUsage().data
  const count = repos.data?.length ?? 0
  const room = !limits || limits.repositories < limits.repositories_max

  return (
    <div className="mx-auto max-w-6xl px-6 pt-10 pb-20">
      <PageHeader
        title="Repositories"
        actions={
          count > 1 ? (
            <ButtonLink to="/repos/new" variant="primary">
              <Plus className="size-4" aria-hidden="true" />
              Add repository
            </ButtonLink>
          ) : null
        }
      >
        {limits && (
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            <span>
              {limits.repositories} of {limits.repositories_max} repositories
            </span>
            <span>
              {limits.questions_left} of {limits.questions_per_day} questions left today
            </span>
          </span>
        )}
      </PageHeader>

      <div className="mt-8">
        {repos.isPending ? (
          <PageLoader label="Loading repositories" />
        ) : repos.isError ? (
          <ErrorNotice error={repos.error} onRetry={() => void repos.refetch()} />
        ) : count === 0 ? (
          <UnchartedSheet first />
        ) : count === 1 ? (
          <div className="space-y-6">
            <RepoSheet repo={repos.data[0]} wide />
            <UnchartedSheet first={false} />
          </div>
        ) : (
          <ul className={`grid gap-6 sm:grid-cols-2 ${count > 4 ? 'lg:grid-cols-3' : ''}`}>
            {repos.data.map((repo) => (
              <li key={repo.id}>
                <RepoSheet repo={repo} />
              </li>
            ))}
            {room && (
              <li>
                <NextSheet />
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
