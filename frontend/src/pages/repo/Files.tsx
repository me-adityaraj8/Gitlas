/** File explorer: a tree of indexed files and a viewer with imports and line links. */
import { ExternalLink, MessageSquareText, Waypoints } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { MouseEvent } from 'react'
import { Link, useSearchParams } from 'react-router'

import { CodeView } from '../../components/CodeView'
import type { LineRange } from '../../components/CodeView'
import { FileTree } from '../../components/FileTree'
import { NotReady } from '../../components/NotReady'
import { ButtonLink, ErrorNotice, PageLoader, PathLabel } from '../../components/ui'
import { formatBytes, formatNumber, githubLines, languageLabel, lineRange } from '../../lib/format'
import { rankPaths } from '../../lib/match'
import { useFile, useFiles } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink, parseLines, repoPath } from '../../lib/repoPages'
import { buttonClass, inputClass } from '../../lib/styles'
import type { FileContent, RepositoryDetail } from '../../lib/types'

type Relation = 'imports' | 'imported_by' | 'packages'

// File ke rishte dikhata hai: yeh file kya import karti hai, ise kaun import karta hai, aur kaunse
// bahar ke packages use karti hai. Ek group click karne pe uski list khulti hai, aur files pe click
// karke wahan ja sakte ho.
function Relations({ repoId, file }: { repoId: number; file: FileContent }) {
  const [open, setOpen] = useState<Relation | null>(null)
  const groups: { id: Relation; label: string; items: string[] }[] = [
    { id: 'imports', label: 'Imports', items: file.imports },
    { id: 'imported_by', label: 'Imported by', items: file.imported_by },
    { id: 'packages', label: 'Packages', items: file.packages },
  ]
  const current = groups.find((group) => group.id === open)

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {groups.map((group) => (
          <button
            key={group.id}
            type="button"
            disabled={group.items.length === 0}
            aria-expanded={open === group.id}
            onClick={() => setOpen(open === group.id ? null : group.id)}
            className={`rounded-md border px-2.5 py-1 text-[12px] transition-colors disabled:cursor-default disabled:opacity-50 ${
              open === group.id
                ? 'border-mist-faint bg-slate-raised text-mist'
                : 'border-hairline text-mist-muted enabled:hover:border-hairline-strong enabled:hover:text-mist'
            }`}
          >
            {group.label} <span className="ml-1 tabular-nums text-mist-faint">{group.items.length}</span>
          </button>
        ))}
      </div>
      {current && (
        <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-[13px]">
          {current.items.map((item) =>
            current.id === 'packages' ? (
              <li key={item} className="font-mono text-mist-muted">
                {item}
              </li>
            ) : (
              <li key={item}>
                <Link to={fileLink(repoId, item)} className="hover:underline">
                  <PathLabel path={item} />
                </Link>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}

// Chuni hui file ka viewer: path, language, lines, size, "Ask about this file", GitHub link,
// imports, aur syntax-highlighted code. Chuni lines URL mein rehti hain, isliye link share karne pe
// wahi lines highlight hoti hain.
function FileViewer({ repo, path, lines }: { repo: RepositoryDetail; path: string; lines: LineRange | null }) {
  const file = useFile(repo.id, path)
  const [, setParams] = useSearchParams()

  // Line number pe click se woh line chunta hai, Shift+click se range badhata hai, aur selection
  // URL (?lines=) mein likhta hai.
  // Click a line number to select it; shift-click to extend the selection.
  function selectLine(line: number, event: MouseEvent) {
    const start = event.shiftKey && lines ? Math.min(lines.start, line) : line
    const end = event.shiftKey && lines ? Math.max(lines.start, line) : line
    setParams({ path, lines: start === end ? String(start) : `${start}-${end}` }, { replace: true })
  }

  if (file.isPending) return <PageLoader label="Loading file" />
  if (file.isError) {
    return (
      <div className="p-6">
        <ErrorNotice error={file.error} />
      </div>
    )
  }

  const data = file.data
  const question = encodeURIComponent(`What does ${data.path} do, and how is it used?`)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-hairline px-5 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-normal">
              <PathLabel path={data.path} />
            </h1>
            <div className="mt-1 flex flex-wrap gap-x-4 text-[12px] text-mist-faint">
              <span>{languageLabel(data.language)}</span>
              <span>{formatNumber(data.line_count)} lines</span>
              <span>{formatBytes(data.size_bytes)}</span>
              {lines && <span className="text-highlight">Selected {lineRange(lines.start, lines.end)}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ButtonLink
              to={`${repoPath(repo.id, 'map')}?${new URLSearchParams({ path: data.path, view: 'impact' })}`}
              variant="ghost"
              className="h-8"
            >
              <Waypoints className="size-4" aria-hidden="true" />
              Impact
            </ButtonLink>
            <ButtonLink to={`${repoPath(repo.id, 'ask')}?q=${question}`} variant="ghost" className="h-8">
              <MessageSquareText className="size-4" aria-hidden="true" />
              Ask about this file
            </ButtonLink>
            <a
              href={githubLines(repo.html_url, repo.commit_sha, data.path, lines?.start, lines?.end)}
              target="_blank"
              rel="noreferrer noopener"
              className={buttonClass('secondary', 'h-8')}
            >
              GitHub
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
        <Relations repoId={repo.id} file={data} />
      </div>
      <CodeView
        code={data.content}
        language={data.language}
        path={data.path}
        highlight={lines}
        onLineClick={selectLine}
        scrollToHighlight
        className="min-h-0 flex-1 max-md:max-h-[70dvh]"
      />
    </div>
  )
}

// Jab koi file chuni na ho tab dikhta hai: README aur "padhna yahan se shuru karo" wali files ke
// shortcuts, taaki naya user bhatke nahi.
function StartHere({ repo, onOpen }: { repo: RepositoryDetail; onOpen: (path: string) => void }) {
  const readme = repo.insights?.signals.readme
  const entries = repo.insights?.entry_points.slice(0, 5) ?? []
  const suggestions = [...(readme ? [{ path: readme, reason: 'Project README' }] : []), ...entries]
  return (
    <div className="mx-auto max-w-lg px-6 py-16">
      <h1 className="text-lg">Pick a file to read</h1>
      <p className="mt-1.5 text-sm text-mist-muted">
        Browse the tree, filter it by name, or press Cmd+K to jump to any file.
      </p>
      {suggestions.length > 0 && (
        <ul className="mt-6 space-y-1">
          {suggestions.map((item) => (
            <li key={item.path}>
              <button
                type="button"
                onClick={() => onOpen(item.path)}
                className="w-full rounded-md px-3 py-2 text-left hover:bg-slate"
              >
                <PathLabel path={item.path} className="text-[13px]" />
                <span className="block text-[12px] text-mist-faint">{item.reason}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// File explorer ki poori screen: left mein filter aur folder tree (filter likhne pe ranked list),
// right mein file viewer. Kaunsi file khuli hai, woh URL ke ?path= se aata hai.
function FilesReady({ repo }: { repo: RepositoryDetail }) {
  const [params, setParams] = useSearchParams()
  const selected = params.get('path')
  const lines = parseLines(params.get('lines'))
  const files = useFiles(repo.id)
  const [filter, setFilter] = useState('')
  const paths = useMemo(() => files.data?.map((file) => file.path) ?? [], [files.data])
  const matches = filter.trim() ? rankPaths(files.data ?? [], filter).slice(0, 200) : []

  // File kholta hai: URL mein ?path= set karke (purani line selection hat jaati hai).
  const open = (path: string) => setParams({ path })

  return (
    <div className="md:grid md:h-[calc(100dvh-3rem)] md:grid-cols-[17rem_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col border-b border-hairline md:border-r md:border-b-0">
        <div className="p-3">
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter files by name"
            aria-label="Filter files by name"
            className={`${inputClass} h-8 text-[13px]`}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-4 max-md:max-h-72">
          {files.isPending ? (
            <PageLoader label="Loading files" />
          ) : files.isError ? (
            <ErrorNotice error={files.error} className="mx-1.5" />
          ) : filter.trim() ? (
            <ul className="font-mono">
              {matches.length === 0 && (
                <li className="px-3 py-2 text-[13px] text-mist-faint">No file names match.</li>
              )}
              {matches.map((file) => (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => open(file.path)}
                    className={`w-full truncate rounded px-2 py-1 text-left text-[13px] hover:bg-slate-raised ${
                      file.path === selected ? 'bg-slate-raised text-mist' : 'text-mist-muted'
                    }`}
                  >
                    <PathLabel path={file.path} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <FileTree paths={paths} selected={selected} onSelect={open} />
          )}
        </div>
        <div className="border-t border-hairline px-4 py-2 text-[12px] text-mist-faint">
          {formatNumber(paths.length)} files indexed
        </div>
      </div>
      <div className="min-h-0 min-w-0">
        {selected ? (
          <FileViewer key={selected} repo={repo} path={selected} lines={lines} />
        ) : (
          <StartHere repo={repo} onOpen={open} />
        )}
      </div>
    </div>
  )
}

// Files tab ka entry: repo ready ho toh FilesReady, warna NotReady.
export function Files() {
  const repo = useRepo()
  return repo.status === 'ready' ? <FilesReady repo={repo} /> : <NotReady repo={repo} />
}
