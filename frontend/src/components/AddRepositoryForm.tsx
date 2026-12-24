import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'

import { formatNumber } from '../lib/format'
import { useAddRepository, useUsage } from '../lib/queries'
import { inputClass } from '../lib/styles'
import { Button, ErrorNotice, Spinner } from './ui'

const EXAMPLES = ['expressjs/express', 'pallets/flask', 'sindresorhus/ky']

// GitHub link ya owner/name daal ke repo add karne ka form. Submit pe indexing shuru karta hai aur
// repo ke page pe le jaata hai; examples pe click karke field bhar sakte ho. Kuch bhi tab tak shuru
// nahi hota jab tak user submit na kare.
/**
 * Paste a GitHub link (or owner/name), start indexing, then open the repository.
 * initialUrl fills the field (a public wiki's "Index" link passes one); nothing
 * starts until the user submits.
 */
export function AddRepositoryForm({
  autoFocus = false,
  initialUrl = '',
}: {
  autoFocus?: boolean
  initialUrl?: string
}) {
  const [url, setUrl] = useState(initialUrl.slice(0, 300))
  const add = useAddRepository()
  const limits = useUsage().data
  const navigate = useNavigate()

  // Form submit pe page reload rokta hai, khaali value ya chal rahi request ho toh kuch nahi karta,
  // warna repo add karke uske page pe navigate karta hai.
  function submit(event: FormEvent) {
    event.preventDefault()
    const value = url.trim()
    if (!value || add.isPending) return
    add.mutate(value, { onSuccess: (repo) => navigate(`/repos/${repo.id}`) })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="repo-url" className="block text-sm font-medium">
        GitHub repository
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="repo-url"
          className={`${inputClass} font-mono text-[14px]`}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://github.com/owner/name"
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="submit" variant="primary" disabled={add.isPending || !url.trim()} className="h-10">
          {add.isPending && <Spinner />}
          Add and index
        </Button>
      </div>
      <p className="text-[13px] text-ink-faint">
        A link or owner/name works. Try{' '}
        {EXAMPLES.map((example, index) => (
          <span key={example}>
            <button
              type="button"
              onClick={() => setUrl(example)}
              className="font-mono text-ink-muted underline decoration-line-strong underline-offset-2 hover:text-ink"
            >
              {example}
            </button>
            {index < EXAMPLES.length - 2 ? ', ' : index === EXAMPLES.length - 2 ? ' or ' : '.'}
          </span>
        ))}
      </p>
      <p className="text-[13px] text-ink-faint">
        Works with public repositories.
        {limits &&
          ` Very large ones (over ${formatNumber(limits.max_repo_files)} files or ${limits.max_repo_bytes / 1_000_000} MB of code) are indexed in part, main code first.`}
      </p>
      {add.isError && <ErrorNotice error={add.error} />}
    </form>
  )
}
