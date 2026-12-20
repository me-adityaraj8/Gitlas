import { useSearchParams } from 'react-router'

import { AddRepositoryForm } from '../components/AddRepositoryForm'
import { PageHeader } from '../components/ui'

const WHAT_HAPPENS = [
  'Gitlas downloads one snapshot of the default branch at its latest commit. It never runs the repository’s code.',
  'Dependencies, build output, lockfiles, binaries, very large files and anything that looks like a secrets file are skipped. Secret-looking values inside other files are redacted.',
  'The rest is split along functions, classes and headings and indexed for keyword search, plus semantic search when the server has an embeddings key.',
  'Very large repositories are indexed in part. The overview lists what was skipped and why.',
]

// /repos/new page: repo add karne ka form aur saaf list ki index hone pe kya hoga. URL mein ?url=
// ho (public wiki ke "Index" link se) toh field pehle se bhara milta hai.
export function AddRepository() {
  // /repos/new?url=... (from a public wiki's "Index" link) fills in the field.
  const [params] = useSearchParams()
  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <PageHeader title="Add a repository">
        Public GitHub repositories only. Indexing starts right away and runs in the background.
      </PageHeader>
      <div className="mt-8">
        <AddRepositoryForm autoFocus initialUrl={params.get('url') ?? ''} />
      </div>
      <section className="mt-12 border-t border-hairline pt-8">
        <h2 className="text-[15px]">What happens next</h2>
        <ul className="mt-4 space-y-3 text-[15px] text-mist-muted">
          {WHAT_HAPPENS.map((line) => (
            <li key={line} className="flex gap-3">
              <span className="mt-2.5 size-1 shrink-0 rounded-full bg-mist-faint" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
