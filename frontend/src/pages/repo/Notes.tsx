/** Private notes about a repository, saved while you write. The page itself is components/Logbook.tsx. */
import { useEffect, useMemo, useRef, useState } from 'react'

import { Logbook } from '../../components/Logbook'
import { PageHeader } from '../../components/ui'
import { buildAreas } from '../../lib/areas'
import { buildGraph } from '../../lib/graph'
import { starterLines } from '../../lib/notes'
import { useFiles, useGraph, useSaveNotes, useSuggestions } from '../../lib/queries'
import { useRepo } from '../../lib/repo'
import { fileLink, repoPath } from '../../lib/repoPages'
import type { RepoFile, RepositoryDetail } from '../../lib/types'

const SAVE_AFTER_MS = 900
const NO_FILES: RepoFile[] = []

// Notes page. key={repo.id} isliye ki doosre repo pe jaate hi page naya bane, warna ek repo ke notes
// doosre mein save ho sakte the.
export function Notes() {
  const repo = useRepo()
  return <RepoNotes key={repo.id} repo={repo} />
}

// Notes ko apne aap save karta hai: likhna rukne ke thodi der baad, aur page chhodte waqt bhi.
// `draft` sirf tab hota hai jab kuch save hona baaki ho; warna server wala text dikhta hai, isliye
// purana text kabhi naye ke upar save nahi hota.
function useAutosave(repo: RepositoryDetail) {
  const save = useSaveNotes(repo.id)
  const { mutate, reset, isPending, isError } = save
  const [draft, setDraft] = useState<string | null>(null)
  const unsaved = useRef<string | null>(null)

  // Abhi ka text save karta hai. Is beech kuch aur likha gaya ho toh draft bana rehta hai aur phir
  // se save hota hai.
  function saveNow() {
    if (draft === null || isPending) return
    mutate(draft, { onSuccess: () => setDraft((now) => (now === draft ? null : now)) })
  }

  // Naya text rakhta hai. Pichhla save fail hua tha toh woh error hata deta hai, taaki phir koshish
  // ho.
  function write(text: string) {
    if (isError) reset()
    setDraft(text)
  }

  useEffect(() => {
    unsaved.current = draft
    if (draft === null) return
    const timer = isPending || isError ? undefined : setTimeout(saveNow, SAVE_AFTER_MS)
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('beforeunload', warn)
    }
  })

  // Leaving for another page of the app: save what the timer hasn't yet.
  useEffect(
    () => () => {
      if (unsaved.current !== null) mutate(unsaved.current)
    },
    [mutate],
  )

  let status = 'Saves as you write'
  if (isError) status = 'Not saved'
  else if (draft !== null) status = 'Saving'
  else if (save.isSuccess) status = 'Saved'
  return { text: draft ?? repo.notes, write, saveNow, status, failed: isError }
}

// Is repo ka logbook: files, folder ke rang aur shuruaati lines laata hai, aur save ki haalat dikhata
// hai.
function RepoNotes({ repo }: { repo: RepositoryDetail }) {
  const { text, write, saveNow, status, failed } = useAutosave(repo)
  const files = useFiles(repo.id)
  const suggestions = useSuggestions(repo.id)
  const graphFiles = useGraph(repo.id, repo.commit_sha).data?.files
  const areas = useMemo(() => (graphFiles ? buildAreas(buildGraph(graphFiles)) : null), [graphFiles])

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader title="Notes">Only you can see these.</PageHeader>
      <div className="mt-6">
        <Logbook
          name={repo.name}
          text={text}
          onChange={write}
          onSave={saveNow}
          files={files.data ?? NO_FILES}
          areas={areas}
          starters={starterLines(repo.insights, suggestions.data ?? [])}
          fileTo={(path) => fileLink(repo.id, path)}
          askTo={(question) => `${repoPath(repo.id, 'ask')}?q=${encodeURIComponent(question)}`}
          status={
            failed ? (
              <span className="text-failed">
                {status}.{' '}
                <button type="button" onClick={saveNow} className="underline">
                  Try again
                </button>
              </span>
            ) : (
              status
            )
          }
        />
      </div>
    </div>
  )
}
