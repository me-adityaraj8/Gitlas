/** Code search in three modes: keyword, semantic, and hybrid (both, merged). */
import { Search as SearchIcon } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'

import { CodeView } from '../../components/CodeView'
import { NotReady } from '../../components/NotReady'
import { Button, ErrorNotice, Notice, PageLoader, PathLabel, Spinner } from '../../components/ui'
import { lineRange } from '../../lib/format'
import { useSearch } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink } from '../../lib/repoPages'
import { inputClass } from '../../lib/styles'
import type { RepositoryDetail, SearchMode, SearchResult } from '../../lib/types'

const MODES: { id: SearchMode; label: string; hint: string }[] = [
  { id: 'hybrid', label: 'Hybrid', hint: 'Names and meaning, merged into one ranking' },
  { id: 'keyword', label: 'Keyword', hint: 'Exact names, words and error messages' },
  { id: 'semantic', label: 'Semantic', hint: 'Describe what the code does in plain words' },
]

// URL ke `mode` ko sahi search mode mein badalta hai; galat ya khaali ho toh "hybrid", jo sabse
// achha default hai.
function readMode(value: string | null): SearchMode {
  return MODES.find((mode) => mode.id === value)?.id ?? 'hybrid'
}

// Search ka input aur button. Apna text khud rakhta hai, aur `key={query}` se URL badalne pe naye
// query se dobara shuru hota hai.
function SearchBox({ initial, onSearch }: { initial: string; onSearch: (query: string) => void }) {
  const [text, setText] = useState(initial)
  // Form submit pe page reload rokta hai aur khaali na ho toh trim kiya text search ke liye bhejta
  // hai.
  function submit(event: FormEvent) {
    event.preventDefault()
    if (text.trim()) onSearch(text.trim())
  }
  return (
    <form onSubmit={submit} className="flex gap-2" role="search">
      <div className="relative flex-1">
        <SearchIcon
          className="pointer-events-none absolute top-3 left-3 size-4 text-mist-faint"
          aria-hidden="true"
        />
        <input
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="verify_token, “where passwords are hashed”, ECONNRESET…"
          aria-label="Search the code"
          className={`${inputClass} pl-9`}
          maxLength={300}
        />
      </div>
      <Button type="submit" variant="primary" className="h-10" disabled={!text.trim()}>
        Search
      </Button>
    </form>
  )
}

// Ek search result: file path, symbol aur lines ka link (file explorer mein wahi lines kholta hai),
// neeche code snippet jisme match wali lines mark hoti hain.
function Result({ repoId, result }: { repoId: number; result: SearchResult }) {
  return (
    <li className="overflow-hidden rounded-lg border border-hairline">
      <Link
        to={fileLink(repoId, result.path, result.start_line, result.end_line)}
        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-hairline bg-slate/60 px-4 py-2 transition-colors hover:bg-slate"
      >
        <span className="min-w-0 text-[13px]">
          <PathLabel path={result.path} />
          {result.symbol && (
            <span className="ml-3 font-mono text-mist-muted">{result.symbol}</span>
          )}
        </span>
        <span className="text-[12px] text-mist-faint">{lineRange(result.start_line, result.end_line)}</span>
      </Link>
      <CodeView
        code={result.snippet}
        language={result.language}
        path={result.path}
        firstLine={result.snippet_start_line}
        marked={result.match_lines}
        className="max-h-80"
      />
    </li>
  )
}

// Search ki poori screen: box, mode chunna (hybrid, keyword, semantic), aur results. Query aur mode
// URL mein rehte hain, taaki back button aur shared links kaam karein; embeddings na hon toh batata
// hai ki keyword results aa rahe hain.
function SearchReady({ repo }: { repo: RepositoryDetail }) {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const mode = readMode(params.get('mode'))
  const search = useSearch(repo.id, query, mode)
  const noEmbeddings = repo.chunks_embedded === 0

  // Naya search URL mein likhta hai (q aur mode). URL badalte hi useSearch khud nayi request bhejta
  // hai.
  const go = (q: string, m: SearchMode) => setParams(q ? { q, mode: m } : { mode: m })

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="sr-only">Search {repo.full_name}</h1>
      <SearchBox key={query} initial={query} onSearch={(text) => go(text, mode)} />

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="inline-flex rounded-md border border-hairline p-0.5" role="radiogroup" aria-label="Search mode">
          {MODES.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={mode === option.id}
              onClick={() => go(query, option.id)}
              title={option.hint}
              className={`rounded px-3 py-1 text-[13px] transition-colors ${
                mode === option.id ? 'bg-slate-raised text-mist' : 'text-mist-muted hover:text-mist'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="text-[13px] text-mist-faint">{MODES.find((m) => m.id === mode)?.hint}</span>
      </div>

      {noEmbeddings && mode !== 'keyword' && (
        <Notice className="mt-4">
          This repository has no embeddings, so semantic and hybrid searches return keyword
          results.
        </Notice>
      )}

      <div className="mt-8">
        {!query ? (
          <div className="max-w-2xl space-y-3 text-[15px] text-mist-muted">
            <p>
              <span className="text-mist">Keyword</span> finds exact identifiers such as{' '}
              <code className="font-mono text-mist">createServer</code>, config keys and error
              messages.
            </p>
            <p>
              <span className="text-mist">Semantic</span> finds code by what it does, like
              “retry failed requests” or “where sessions expire”.
            </p>
            <p>
              <span className="text-mist">Hybrid</span> runs both and merges the rankings. It is
              usually the best place to start.
            </p>
          </div>
        ) : search.isPending ? (
          <PageLoader label="Searching" />
        ) : search.isError ? (
          <ErrorNotice error={search.error} onRetry={() => void search.refetch()} />
        ) : (
          <div className={search.isFetching ? 'opacity-60 transition-opacity' : ''}>
            <div className="mb-4 flex items-center gap-2 text-[13px] text-mist-faint">
              {search.isFetching && <Spinner className="size-3.5" />}
              {search.data.results.length} results in {search.data.took_ms} ms
            </div>
            {search.data.notice && <Notice className="mb-4">{search.data.notice}</Notice>}
            {search.data.files.length > 0 && (
              <div className="mb-6">
                <h2 className="mb-2 text-[13px] font-normal text-mist-faint">Files with matching names</h2>
                <ul className="flex flex-wrap gap-2">
                  {search.data.files.map((file) => (
                    <li key={file.path}>
                      <Link
                        to={fileLink(repo.id, file.path)}
                        className="block rounded-md border border-hairline px-2.5 py-1 text-[13px] hover:border-hairline-strong"
                      >
                        <PathLabel path={file.path} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {search.data.results.length === 0 ? (
              <p className="text-[15px] text-mist-muted">
                Nothing matched “{query}”. Try other words
                {mode === 'keyword' ? ', or switch to semantic search to search by meaning.' : '.'}
              </p>
            ) : (
              <ol className="space-y-4">
                {search.data.results.map((result) => (
                  <Result key={result.chunk_id} repoId={repo.id} result={result} />
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// Search tab ka entry: repo ready ho toh SearchReady, warna NotReady.
export function Search() {
  const repo = useRepo()
  return repo.status === 'ready' ? <SearchReady repo={repo} /> : <NotReady repo={repo} />
}
