/**
 * The frame for one repository: a side rail with its pages, and the page itself.
 * The repository is loaded once here and handed to pages through the outlet
 * context (read it with useRepo() from lib/repo.ts).
 */
import { ExternalLink } from 'lucide-react'
import { NavLink, Outlet, useLocation, useParams } from 'react-router'

import { ButtonLink, ErrorNotice, PageLoader, StatusLabel } from '../../components/ui'
import { ApiError } from '../../lib/api'
import { shortSha } from '../../lib/format'
import { usePrefetchRepoWiki, useRepository } from '../../lib/queries'
import { REPO_PAGES, repoPath } from '../../lib/repoPages'
import type { RepositoryDetail } from '../../lib/types'

// Repo ke pages ki side bar (Overview, Wiki, Files, Search, Ask...) status, commit aur GitHub link
// ke saath. Wiki link pe hover ya focus hote hi wiki pehle se load hone lagti hai.
function RepoRail({ repo }: { repo: RepositoryDetail }) {
  // The wiki is the biggest page to load: start when the pointer heads for its link.
  const prefetchWiki = usePrefetchRepoWiki()
  // Is repo ki wiki pehle se laa leta hai (prefetch), taaki Wiki tab turant khule.
  const warmUp = () => prefetchWiki(repo.id)

  return (
    <aside className="border-b border-line md:sticky md:top-12 md:flex md:h-[calc(100dvh-3rem)] md:flex-col md:border-r md:border-b-0">
      <div className="px-4 pt-5 pb-3">
        <div className="truncate text-[13px] text-ink-muted">{repo.owner}</div>
        <div className="truncate font-semibold" title={repo.full_name}>
          {repo.name}
        </div>
        <div className="mt-2">
          <StatusLabel status={repo.status} />
        </div>
      </div>
      <nav
        aria-label={`${repo.full_name} pages`}
        className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible"
      >
        {REPO_PAGES.map((page) => (
          <NavLink
            key={page.path}
            to={repoPath(repo.id, page.path)}
            end={page.path === ''}
            onMouseEnter={page.path === 'wiki' ? warmUp : undefined}
            onFocus={page.path === 'wiki' ? warmUp : undefined}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
                isActive
                  ? 'bg-raised font-medium text-ink'
                  : 'text-ink-muted hover:bg-panel hover:text-ink'
              }`
            }
          >
            <page.icon className="size-4 shrink-0" aria-hidden="true" />
            {page.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto hidden space-y-1.5 border-t border-line px-4 py-4 text-[12px] text-ink-faint md:block">
        {repo.commit_sha && (
          <p>
            {repo.default_branch} at <span className="font-mono">{shortSha(repo.commit_sha)}</span>
          </p>
        )}
        <a
          href={repo.html_url}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 hover:text-ink"
        >
          View on GitHub
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>
    </aside>
  )
}

// Page ke neeche "Connect MCP" button ke liye khaali jagah deta hai, warna wiki ka "Next" link jaisi
// aakhri cheez button ke neeche dab jaati. Ask, Map aur Files apne panels ke andar scroll hote hain,
// isliye wahan yeh jagah panel khud deta hai.
function roomForMcpButton(pathname: string): string {
  if (/\/(ask|map|files)$/.test(pathname)) return ''
  if (pathname.endsWith('/pulls')) return 'pb-16 lg:pb-0'
  return 'pb-16'
}

// Ek repo ke saare pages ka frame. Repo yahin ek baar load hota hai aur Outlet context se har page
// ko milta hai (useRepo); repo na mile ya user ka na ho toh saaf message dikhata hai.
export function RepoLayout() {
  const id = Number(useParams().repoId)
  const repo = useRepository(id)
  const { pathname } = useLocation()

  if (repo.isPending) return <PageLoader label="Loading repository" />
  if (repo.isError) {
    const missing = repo.error instanceof ApiError && [404, 422].includes(repo.error.status)
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-6 py-10">
        <ErrorNotice
          error={missing ? new Error('This repository doesn’t exist or isn’t yours.') : repo.error}
          onRetry={missing ? undefined : () => void repo.refetch()}
        />
        <ButtonLink to="/repos">Back to repositories</ButtonLink>
      </div>
    )
  }

  return (
    <div className="md:grid md:grid-cols-[13.5rem_minmax(0,1fr)]">
      <RepoRail repo={repo.data} />
      <div className={`min-w-0 ${roomForMcpButton(pathname)}`}>
        <Outlet context={repo.data} />
      </div>
    </div>
  )
}
