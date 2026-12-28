/**
 * One repository as a sheet of the atlas: a relief map of its main folders, what it is,
 * and the pages people open most. An only repository gets a wide sheet with more on it.
 */
import { BookOpenText, FolderTree, MessageSquareText, Trash2, Waypoints } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import { shortFolder } from '../lib/areas'
import { formatNumber, relativeTime } from '../lib/format'
import { useDeleteRepository } from '../lib/queries'
import { HEIGHT, WIDTH, drawLand, layLand } from '../lib/relief'
import { indexingProgress, isWorking, stageLabel } from '../lib/repo'
import { repoPath } from '../lib/repoPages'
import { useTheme } from '../lib/theme'
import type { Repository } from '../lib/types'
import { ContourArt } from './ContourArt'
import { Button, ErrorNotice, ProgressBar, Spinner } from './ui'

const DOORS = [
  { page: 'ask', label: 'Ask', icon: MessageSquareText, about: 'Answers with the lines behind them' },
  { page: 'map', label: 'Map', icon: Waypoints, about: 'What a change to a file could reach' },
  { page: 'wiki', label: 'Wiki', icon: BookOpenText, about: 'Pages that explain how it works' },
  { page: 'files', label: 'Files', icon: FolderTree, about: 'The code, with its imports' },
]

// Repo ka relief map aur uspe main folders ke naam, pehle asli code wale. Screen reader ke liye chhupa hai, kyunki
// sheet pe likhi jaankari hi kaafi hai.
function ReliefMap({ repo, names }: { repo: Repository; names: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  const land = useMemo(() => layLand(repo.folders, repo.id), [repo.folders, repo.id])

  useEffect(() => {
    if (canvas.current) drawLand(canvas.current, land, theme)
  }, [land, theme])

  return (
    <div aria-hidden="true" className="absolute inset-0">
      <canvas ref={canvas} className="size-full object-cover" />
      {land.places.slice(0, names).map((place) => (
        <span
          key={place.name}
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded bg-(--map-halo) px-1.5 font-mono text-[11.5px] leading-5 whitespace-nowrap"
          style={{ left: `${(place.x / WIDTH) * 100}%`, top: `${(place.y / HEIGHT) * 100}%` }}
        >
          {shortFolder(place.name, 20)}
        </span>
      ))}
    </div>
  )
}

// Delete se pehle ka sawaal, sheet ki jaankari ki jagah: kya kya jayega, phir Delete ya Cancel. Notes aur
// conversations wapas nahi aate, isliye ek click pe kabhi delete nahi hota.
function ConfirmDelete({ repo, onCancel }: { repo: Repository; onCancel: () => void }) {
  const remove = useDeleteRepository()
  return (
    <div className="relative mt-1.5 flex flex-1 flex-col gap-4 text-sm">
      <p className="text-ink-muted">
        Delete it with its conversations, notes and wiki? This can’t be undone. The code on GitHub stays as it is.
      </p>
      {remove.isError && <ErrorNotice error={remove.error} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(repo.id)}>
          {remove.isPending && <Spinner />}
          Delete repository
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

// Ek repo ki sheet: map, naam, thodi jaankari aur seedhe raaste (Ask, Map, Wiki, Files). `wide` tab
// jab user ke paas yahi ek repo ho. Index chal raha ho toh map ki jagah khaali paani aur progress.
// Naam ke paas wala delete button pehle poochta hai; indexing chalte waqt band rehta hai.
export function RepoSheet({ repo, wide = false }: { repo: Repository; wide?: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const trash = useRef<HTMLButtonElement>(null)
  const languages = Object.entries(repo.languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name)
  const ready = repo.status === 'ready'
  const facts = [
    languages.join(', '),
    ready && `${formatNumber(repo.files_indexed)} ${repo.files_indexed === 1 ? 'file' : 'files'}`,
    repo.indexed_at ? `Indexed ${relativeTime(repo.indexed_at)}` : `Added ${relativeTime(repo.created_at)}`,
  ].filter(Boolean)

  return (
    <article
      className={`group relative flex h-full flex-col overflow-hidden rounded-xl border border-line-strong bg-panel transition-colors hover:border-ink-faint ${
        wide ? 'lg:grid lg:grid-cols-[1.55fr_1fr]' : ''
      }`}
    >
      <div className={`relative aspect-[8/5] overflow-hidden bg-sea ${wide ? '' : 'border-b border-line'}`}>
        {repo.folders.length > 0 ? <ReliefMap repo={repo} names={wide ? 6 : 3} /> : <ContourArt />}
        {isWorking(repo) && (
          <div className="absolute inset-x-4 bottom-4 rounded-lg border border-line-strong bg-panel px-4 py-3">
            <ProgressBar value={indexingProgress(repo)} label={`Indexing ${repo.full_name}`} />
            <p className="mt-2 text-[13px] text-ink-muted">{stageLabel(repo)}</p>
          </div>
        )}
      </div>

      <div className={`flex flex-1 flex-col ${wide ? 'p-6 lg:p-8' : 'p-5'}`}>
        <div className="flex items-start justify-between gap-3">
          <h2 className={`wrap-anywhere ${wide ? 'text-2xl' : 'text-[16px]'}`}>
            {/* The link covers the whole sheet; the buttons and links around it lie on top. */}
            <Link to={repoPath(repo.id)} className="after:absolute after:inset-0">
              <span className="font-normal text-ink-muted">{repo.owner}/</span>
              {repo.name}
            </Link>
          </h2>
          <button
            ref={trash}
            type="button"
            aria-label={`Delete ${repo.full_name}`}
            title="Delete"
            aria-expanded={confirming}
            disabled={isWorking(repo)}
            onClick={() => setConfirming(!confirming)}
            className="relative -mt-1 -mr-2 grid size-8 shrink-0 place-items-center rounded-md text-ink-faint transition-colors hover:bg-raised hover:text-failed disabled:pointer-events-none disabled:opacity-40"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
        {confirming ? (
          <ConfirmDelete
            repo={repo}
            onCancel={() => {
              setConfirming(false)
              trash.current?.focus()
            }}
          />
        ) : (
          <>
            {repo.description && (
              <p className={`mt-1.5 text-ink-muted ${wide ? 'text-[15px]' : 'line-clamp-2 text-sm'}`}>{repo.description}</p>
            )}
            {repo.status === 'failed' && <p className="mt-1.5 text-sm text-failed">{repo.error}</p>}
            <p className="mt-2.5 mb-5 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-ink-faint">
              {facts.map((fact) => (
                <span key={String(fact)}>{fact}</span>
              ))}
            </p>
            {ready && (
              <nav
                aria-label={`Pages of ${repo.full_name}`}
                className={`relative mt-auto ${wide ? 'divide-y divide-line border-t border-line' : '-mx-2.5 -mb-2 flex flex-wrap'}`}
              >
                {DOORS.map(({ page, label, icon: Icon, about }) => (
                  <Link
                    key={page}
                    to={repoPath(repo.id, page)}
                    className={`flex items-center rounded-md text-ink-muted transition-colors hover:bg-raised hover:text-ink ${
                      wide ? 'gap-3.5 px-2 py-3 text-[15px]' : 'gap-1.5 px-2.5 py-1.5 text-[13.5px]'
                    }`}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className={wide ? 'w-11 font-medium text-ink' : ''}>{label}</span>
                    {wide && <span className="text-[13.5px]">{about}</span>}
                  </Link>
                ))}
              </nav>
            )}
          </>
        )}
      </div>
    </article>
  )
}
