/**
 * The landing page's way into wikis: open one from "owner/name" or any GitHub
 * link, or pick one of the examples.
 */
import { Star } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'

import { formatNumber } from '../lib/format'
import { usePrefetchPublicWiki, useExampleWikis } from '../lib/queries'
import { inputClass } from '../lib/styles'
import { parseRepoInput, publicWikiPath } from '../lib/wiki'
import { Button } from './ui'

// Landing page ka box: "owner/name" ya GitHub link daalo aur us repo ki share ki hui wiki kholo.
// Galat input pe neeche laal hint dikhata hai.
export function WikiFinder() {
  const [value, setValue] = useState('')
  const [invalid, setInvalid] = useState(false)
  const navigate = useNavigate()

  // Input ko parseRepoInput se padhta hai; sahi ho toh /owner/name pe le jaata hai, warna invalid
  // hint dikhata hai.
  function submit(event: FormEvent) {
    event.preventDefault()
    const repo = parseRepoInput(value)
    if (repo) navigate(publicWikiPath(repo.owner, repo.name))
    else setInvalid(true)
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-2">
      <label htmlFor="wiki-repo" className="sr-only">
        GitHub repository
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="wiki-repo"
          className={`${inputClass} font-mono text-[14px]`}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setInvalid(false)
          }}
          placeholder="owner/name or a GitHub link"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid}
          aria-describedby="wiki-repo-hint"
        />
        <Button type="submit" variant="primary" disabled={!value.trim()} className="h-10">
          Open the wiki
        </Button>
      </div>
      <p id="wiki-repo-hint" className={`text-[13px] ${invalid ? 'text-failed' : 'text-ink-faint'}`}>
        {invalid ? (
          'That doesn’t look like a GitHub repository. Try expressjs/express.'
        ) : (
          <>
            Or change <span className="font-mono">github.com</span> to{' '}
            <span className="font-mono">{window.location.host}</span> in a repository&apos;s
            address.
          </>
        )}
      </p>
    </form>
  )
}

// Kuch chune hue example wikis ke cards dikhata hai (jo share ki gayi hon), logon ke add kiye repos
// nahi. Hover ya focus pe wiki pehle se load ho jaati hai, taaki click pe turant khule.
export function ExampleWikis() {
  const wikis = useExampleWikis()
  const prefetch = usePrefetchPublicWiki()
  if (!wikis.data?.length) return null

  return (
    <div className="mt-10">
      <h3 className="text-[15px]">Examples</h3>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {wikis.data.map((wiki) => (
          <li key={wiki.full_name}>
            <Link
              to={publicWikiPath(wiki.owner, wiki.name)}
              onMouseEnter={() => prefetch(wiki.owner, wiki.name)}
              onFocus={() => prefetch(wiki.owner, wiki.name)}
              className="flex h-full flex-col rounded-lg border border-line bg-panel/40 px-4 py-3.5 transition-colors hover:border-line-strong hover:bg-panel"
            >
              <span className="truncate font-medium">
                <span className="font-normal text-ink-muted">{wiki.owner}</span>
                {' / '}
                {wiki.name}
              </span>
              {wiki.description && (
                <span className="mt-1 line-clamp-2 text-[13px] text-ink-muted">
                  {wiki.description}
                </span>
              )}
              <span className="mt-auto flex gap-4 pt-3 text-[12px] text-ink-faint">
                <span className="inline-flex items-center gap-1">
                  <Star className="size-3" aria-hidden="true" />
                  {formatNumber(wiki.stars)}
                  <span className="sr-only">stars</span>
                </span>
                <span>{wiki.pages === 1 ? '1 page' : `${wiki.pages} pages`}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
