/** How files and folders depend on each other, from parsed import statements. */
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'

import { BarList } from '../../components/BarList'
import { NotReady } from '../../components/NotReady'
import { ErrorNotice, Notice, PageHeader, PageLoader, PathLabel, SectionTitle } from '../../components/ui'
import { formatNumber } from '../../lib/format'
import { useArchitecture } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink } from '../../lib/repoPages'
import type { RepositoryDetail } from '../../lib/types'

// Index ho chuke repo ka architecture dikhata hai: sabse zyada import hone wali files, folders
// aapas mein kaise jude hain, folders ka size aur bahar ke packages. Yeh sab import statements
// parse karke nikla hai, model se nahi.
function ArchitectureReady({ repo }: { repo: RepositoryDetail }) {
  const architecture = useArchitecture(repo.id)

  if (architecture.isPending) return <PageLoader label="Reading imports" />
  if (architecture.isError) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-8">
        <ErrorNotice error={architecture.error} onRetry={() => void architecture.refetch()} />
      </div>
    )
  }

  const data = architecture.data
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader title="Architecture">
        Worked out by parsing import statements in Python, JavaScript and TypeScript files.{' '}
        {formatNumber(data.edges)} imports connect files inside the repository.
      </PageHeader>

      {data.edges === 0 && (
        <Notice className="mt-6">
          No imports between files were found. That is normal for single-file projects and for
          languages Gitlas doesn&apos;t parse imports for yet; folders and packages still show.
        </Notice>
      )}

      <div className="mt-10 grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-2">
        {data.most_imported.length > 0 && (
          <section>
            <SectionTitle aside="files that import it">Most imported files</SectionTitle>
            <BarList
              unit=""
              items={data.most_imported.map((item) => ({
                key: item.path,
                label: (
                  <Link to={fileLink(repo.id, item.path)} className="hover:underline">
                    <PathLabel path={item.path} />
                  </Link>
                ),
                value: item.imported_by,
              }))}
            />
          </section>
        )}

        {data.folder_links.length > 0 && (
          <section>
            <SectionTitle aside="imports between folders">How folders connect</SectionTitle>
            <BarList
              unit=""
              items={data.folder_links.slice(0, 15).map((link) => ({
                key: `${link.source}>${link.target}`,
                label: (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    {link.source}
                    <ArrowRight className="size-3 text-mist-faint" aria-label="imports from" />
                    {link.target}
                  </span>
                ),
                value: link.imports,
              }))}
            />
          </section>
        )}

        {data.folders.length > 0 && (
          <section>
            <SectionTitle aside="lines of code">Folders</SectionTitle>
            <BarList
              unit=""
              items={data.folders.map((folder) => ({
                key: folder.path,
                label: <span className="font-mono">{folder.path}</span>,
                value: folder.lines,
                detail: `${formatNumber(folder.files)} files`,
              }))}
            />
          </section>
        )}

        {data.packages.length > 0 && (
          <section>
            <SectionTitle aside="files using each">External packages</SectionTitle>
            <ul className="flex flex-wrap gap-1.5">
              {data.packages.map((pkg) => (
                <li
                  key={pkg.name}
                  className="rounded border border-hairline px-2 py-0.5 font-mono text-[12px] text-mist-muted"
                >
                  {pkg.name} <span className="text-mist-faint">{pkg.files}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

// Architecture tab ka entry: repo ready ho toh ArchitectureReady, warna NotReady (progress ya
// error).
export function Architecture() {
  const repo = useRepo()
  return repo.status === 'ready' ? <ArchitectureReady repo={repo} /> : <NotReady repo={repo} />
}
