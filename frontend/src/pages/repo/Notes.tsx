/** Private notes kept next to a repository. */
import { useState } from 'react'
import type { KeyboardEvent } from 'react'

import { Button, ErrorNotice, PageHeader, Spinner } from '../../components/ui'
import { useSaveNotes } from '../../lib/queries'
import { useRepo } from '../../lib/repo'

const MAX_LENGTH = 20_000

// Repo ke saath rakhe private notes ka page. Unsaved changes aur characters ki ginti dikhata hai,
// aur 20,000 characters tak ki limit rakhta hai.
export function Notes() {
  const repo = useRepo()
  const save = useSaveNotes(repo.id)
  const [text, setText] = useState(repo.notes)
  const dirty = text !== repo.notes

  // Cmd+S ya Ctrl+S dabane pe notes save karta hai, browser ka "page save karo" dialog nahi kholta.
  function onKeyDown(event: KeyboardEvent) {
    // Cmd+S / Ctrl+S saves instead of saving the web page.
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (dirty) save.mutate(text)
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <PageHeader
        title="Notes"
        actions={
          <Button variant="primary" disabled={!dirty || save.isPending} onClick={() => save.mutate(text)}>
            {save.isPending && <Spinner />}
            Save notes
          </Button>
        }
      >
        Only you can see these. Plain text or Markdown.
      </PageHeader>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        maxLength={MAX_LENGTH}
        aria-label={`Notes about ${repo.full_name}`}
        placeholder="What you've learned so far, questions to come back to, files worth rereading."
        className="mt-6 min-h-[60vh] w-full resize-y rounded-lg border border-hairline-strong bg-slate/50 p-4 font-mono text-[14px] leading-relaxed text-mist placeholder:text-mist-faint focus:border-mist-faint focus:outline-none"
      />
      <div className="mt-2 flex justify-between text-[12px] text-mist-faint">
        <span role="status">{dirty ? 'Unsaved changes' : save.isSuccess ? 'Saved' : ''}</span>
        <span className="tabular-nums">
          {text.length.toLocaleString()} of {MAX_LENGTH.toLocaleString()} characters
        </span>
      </div>
      {save.isError && <ErrorNotice error={save.error} className="mt-4" />}
    </div>
  )
}
