/** Shows the code a citation points to, with the cited lines highlighted. */
import { ExternalLink, FolderTree, X } from 'lucide-react'
import { Link } from 'react-router'

import { githubLines, lineRange } from '../lib/format'
import { useFile } from '../lib/queries'
import { fileLink } from '../lib/repoPages'
import type { Citation, Repository } from '../lib/types'
import { CodeView } from './CodeView'
import { ErrorNotice, PageLoader, PathLabel } from './ui'

const iconLink =
  'grid size-8 place-items-center rounded-md text-mist-faint transition-colors hover:bg-slate-raised hover:text-mist'

// Citation wali file ka code dikhata hai, cite ki gayi lines highlight karke wahan tak scroll ke
// saath. Upar se file explorer ya GitHub pe usi lines pe ja sakte ho.
export function SourcePanel({
  repo,
  citation,
  onClose,
}: {
  repo: Repository
  citation: Citation
  onClose?: () => void
}) {
  const file = useFile(repo.id, citation.path)
  const range = { start: citation.start_line, end: citation.end_line }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-hairline px-4 py-2.5">
        <div className="min-w-0 pt-1">
          <PathLabel path={citation.path} className="text-[13px]" />
          <div className="mt-0.5 text-[12px] text-mist-faint">
            {lineRange(citation.start_line, citation.end_line)}
            {citation.symbol ? ` in ${citation.symbol}` : ''}
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <Link
            to={fileLink(repo.id, citation.path, citation.start_line, citation.end_line)}
            className={iconLink}
            title="Open in the file explorer"
          >
            <FolderTree className="size-4" aria-hidden="true" />
            <span className="sr-only">Open in the file explorer</span>
          </Link>
          <a
            href={githubLines(repo.html_url, repo.commit_sha, citation.path, range.start, range.end)}
            target="_blank"
            rel="noreferrer noopener"
            className={iconLink}
            title="Open these lines on GitHub"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            <span className="sr-only">Open these lines on GitHub</span>
          </a>
          {onClose && (
            <button type="button" onClick={onClose} className={`${iconLink} lg:hidden`}>
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Close source</span>
            </button>
          )}
        </div>
      </div>
      {file.isPending ? (
        <PageLoader label="Loading source" />
      ) : file.isError ? (
        <div className="p-4">
          <ErrorNotice error={file.error} />
        </div>
      ) : (
        <CodeView
          code={file.data.content}
          language={file.data.language}
          path={file.data.path}
          highlight={range}
          scrollToHighlight
          className="min-h-0 flex-1"
        />
      )}
    </div>
  )
}
