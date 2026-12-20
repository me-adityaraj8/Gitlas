/**
 * Cmd+K palette: jump to a page of the current repository, one of its files,
 * another repository, or search / ask with what was typed.
 */
import { BookOpen, FileCode, LayoutDashboard, MessageSquareText, Plus, Search } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useMatch, useNavigate } from 'react-router'

import { matchesQuery, rankPaths } from '../lib/match'
import { useFiles, useRepositories } from '../lib/queries'
import { REPO_PAGES, repoPath } from '../lib/repoPages'

type Command = {
  id: string
  group: string
  label: string
  icon: LucideIcon
  to: string
}

// Cmd+K wala palette: type karo aur repo ke page, file, doosre repo, ya "search/ask" pe seedha jao.
// Har render pe typed text se commands ki list banti hai aur keyboard se chuni ja sakti hai.
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const match = useMatch('/repos/:repoId/*')
  const repoId = Number(match?.params.repoId)
  const inRepo = Number.isInteger(repoId) && repoId > 0
  const repos = useRepositories()
  const files = useFiles(repoId, inRepo)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const text = query.trim()
  const commands: Command[] = []
  // Ek command list mein jodta hai (group, label, icon aur kahan le jaana hai).
  const add = (group: string, label: string, icon: LucideIcon, to: string) =>
    commands.push({ id: `${group}:${label}`, group, label, icon, to })

  if (inRepo) {
    const name = repos.data?.find((repo) => repo.id === repoId)?.full_name ?? 'This repository'
    if (text) {
      const q = encodeURIComponent(text)
      add('Actions', `Search the code for “${text}”`, Search, `${repoPath(repoId, 'search')}?q=${q}`)
      add('Actions', `Ask “${text}”`, MessageSquareText, `${repoPath(repoId, 'ask')}?q=${q}`)
    }
    for (const page of REPO_PAGES) {
      if (matchesQuery(page.label, text)) add(name, page.label, page.icon, repoPath(repoId, page.path))
    }
    for (const file of rankPaths(files.data ?? [], text).slice(0, 8)) {
      const to = `${repoPath(repoId, 'files')}?path=${encodeURIComponent(file.path)}`
      add('Files', file.path, FileCode, to)
    }
  }
  if (matchesQuery('All repositories', text)) {
    add('Go to', 'All repositories', LayoutDashboard, '/repos')
  }
  if (matchesQuery('Add a repository', text)) add('Go to', 'Add a repository', Plus, '/repos/new')
  for (const repo of repos.data ?? []) {
    if (matchesQuery(repo.full_name, text)) {
      add('Repositories', repo.full_name, BookOpen, repoPath(repo.id))
    }
  }

  const selected = Math.min(active, Math.max(commands.length - 1, 0))

  // Chuni hui command chalata hai: palette band karke us page pe navigate karta hai.
  function run(command: Command | undefined) {
    if (!command) return
    onClose()
    navigate(command.to)
  }

  // Keyboard se palette chalata hai: upar/neeche arrow se chunna (list ke aakhir se ghoom ke shuru
  // pe), Enter se chalana, Escape se band.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((selected + step + commands.length) % Math.max(commands.length, 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(commands[selected])
    } else if (event.key === 'Escape') {
      onClose()
    }
  }

  // Keep the highlighted row visible while moving with the arrow keys.
  useEffect(() => {
    document.getElementById(`command-${selected}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[12vh]"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-xl overflow-hidden rounded-xl border border-hairline-strong bg-slate shadow-2xl shadow-black/50"
      >
        <div className="flex items-center gap-3 border-b border-hairline px-4">
          <Search className="size-4 text-mist-faint" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
            placeholder={inRepo ? 'Type a file name, a page, or a question' : 'Type a repository or a page'}
            className="h-12 flex-1 bg-transparent text-[15px] text-mist placeholder:text-mist-faint focus:outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-activedescendant={commands.length ? `command-${selected}` : undefined}
          />
        </div>
        <div id="command-list" role="listbox" className="max-h-[min(26rem,60vh)] overflow-y-auto p-1.5">
          {commands.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-mist-faint">Nothing matches “{text}”.</p>
          )}
          {commands.map((command, index) => (
            <div key={command.id}>
              {(index === 0 || commands[index - 1].group !== command.group) && (
                <div className="px-3 pt-2.5 pb-1 text-[12px] text-mist-faint">{command.group}</div>
              )}
              <div
                id={`command-${index}`}
                role="option"
                aria-selected={index === selected}
                onMouseMove={() => setActive(index)}
                onClick={() => run(command)}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm ${
                  index === selected ? 'bg-slate-raised text-mist' : 'text-mist-muted'
                }`}
              >
                <command.icon className="size-4 shrink-0 text-mist-faint" aria-hidden="true" />
                <span className={`truncate ${command.group === 'Files' ? 'font-mono text-[13px]' : ''}`}>
                  {command.label}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
