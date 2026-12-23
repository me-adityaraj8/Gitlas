/** The repository as a flowchart of folders, drawn from parsed import statements. */
import { useMemo } from 'react'
import { useNavigate } from 'react-router'

import { ArchitectureDiagram } from '../../components/ArchitectureDiagram'
import { NotReady } from '../../components/NotReady'
import { ErrorNotice, Notice, PageHeader, PageLoader, SectionTitle } from '../../components/ui'
import { buildGraph } from '../../lib/graph'
import { useArchitecture, useGraph } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { repoPath } from '../../lib/repoPages'
import type { RepositoryDetail } from '../../lib/types'

// Index ho chuke repo ka architecture dikhata hai: folders ka flowchart aur bahar ke packages. Yeh
// sab import statements parse karke nikla hai, model se nahi.
function ArchitectureReady({ repo }: { repo: RepositoryDetail }) {
  const architecture = useArchitecture(repo.id)
  const graphQuery = useGraph(repo.id, repo.commit_sha)
  const navigate = useNavigate()
  const graph = useMemo(() => (graphQuery.data ? buildGraph(graphQuery.data.files) : null), [graphQuery.data])

  const failed = architecture.isError ? architecture : graphQuery.isError ? graphQuery : null
  if (failed) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-8">
        <ErrorNotice error={failed.error} onRetry={() => void failed.refetch()} />
      </div>
    )
  }
  if (!architecture.data || !graph) return <PageLoader label="Reading imports" />

  // Diagram mein kisi file pe click karo toh woh Map page pe khulti hai.
  const openFile = (path: string) =>
    navigate(`${repoPath(repo.id, 'map')}?${new URLSearchParams({ path })}`)

  const { edges, packages } = architecture.data
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader title="Architecture">
        How the code fits together, read from imports in Python, JavaScript and TypeScript files.
      </PageHeader>

      <div className="mt-6">
        {edges === 0 ? (
          <Notice>
            No imports between files were found, so there is nothing to draw. That is normal for
            single-file projects and for languages Gitlas doesn&apos;t parse imports for yet.
          </Notice>
        ) : (
          <ArchitectureDiagram graph={graph} onOpenFile={openFile} />
        )}
      </div>

      {packages.length > 0 && (
        <section className="mt-12">
          <SectionTitle aside="files using each">Packages from outside</SectionTitle>
          <ul className="flex flex-wrap gap-1.5">
            {packages.map((pkg) => (
              <li
                key={pkg.name}
                className="rounded border border-line px-2 py-0.5 font-mono text-[12px] text-ink-muted"
              >
                {pkg.name} <span className="text-ink-faint">{pkg.files}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// Architecture tab ka entry: repo ready ho toh ArchitectureReady, warna NotReady (progress ya
// error).
export function Architecture() {
  const repo = useRepo()
  return repo.status === 'ready' ? <ArchitectureReady repo={repo} /> : <NotReady repo={repo} />
}
