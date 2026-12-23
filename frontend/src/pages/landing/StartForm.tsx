/** The first screen's box for a repository's link. */
import { ArrowRight } from 'lucide-react'

import { Button } from '../../components/ui'
import { useStart } from './useStart'

const EXAMPLES = ['pallets/flask', 'expressjs/express']

// Pehli screen ka box aur "Map it" button. Neeche ke examples sirf box bhar dete hain.
export function StartForm() {
  const { value, setValue, submit } = useStart()
  return (
    <form onSubmit={submit} className="w-full max-w-[29rem]">
      <div className="flex items-center rounded-2xl border border-line-strong bg-panel p-2 shadow-[0_18px_40px_-20px_rgb(0_0_0/0.45)] transition-colors has-[input:focus]:border-accent">
        <label htmlFor="start" className="sr-only">
          GitHub repository to map
        </label>
        <input
          id="start"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="github.com/owner/name"
          autoComplete="off"
          spellCheck={false}
          className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[16px] placeholder:text-ink-faint focus-visible:outline-none"
        />
        <Button type="submit" variant="primary" className="h-11 rounded-xl px-5 text-[15px]">
          Map it
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <p className="mt-3 pl-1 text-[13.5px] text-ink-muted">
        Free to use. Try{' '}
        {EXAMPLES.map((example, index) => (
          <span key={example}>
            {index > 0 && ' or '}
            <button
              type="button"
              onClick={() => setValue(example)}
              className="rounded font-mono text-[13px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
            >
              {example}
            </button>
          </span>
        ))}
        .
      </p>
    </form>
  )
}
