/** The public front page. Its centrepiece is a working example of a cited answer. */
import {
  Boxes,
  FileSearch,
  MessageSquareText,
  Network,
  NotebookPen,
  ScrollText,
  Waypoints,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { CodeView } from '../components/CodeView'
import { Wordmark } from '../components/Logo'
import { Markdown } from '../components/Markdown'
import { SystemStatus } from '../components/SystemStatus'
import { RecentWikis, WikiFinder } from '../components/WikiFinder'
import { ButtonLink, PathLabel } from '../components/ui'
import { useAuth } from '../lib/auth'
import { lineRange } from '../lib/format'
import type { Citation } from '../lib/types'

// A made-up example project, used only to show what an answer looks like.
const EXAMPLE_FILES: Record<string, { firstLine: number; code: string }> = {
  'app/auth.py': {
    firstLine: 12,
    code: `def verify_token(token: str) -> User:
    """Decode a bearer token and load its user."""
    try:
        payload = decode_jwt(token, settings.secret)
    except TokenExpired:
        raise Unauthorized("Session expired")
    return users.get(payload["sub"])`,
  },
  'app/config.py': {
    firstLine: 3,
    code: `class Settings(BaseSettings):
    secret: str
    token_minutes: int = 30


settings = Settings()`,
  },
}

const EXAMPLE_CITATIONS: Citation[] = [
  { id: 'S1', path: 'app/auth.py', start_line: 15, end_line: 17, symbol: 'verify_token' },
  { id: 'S2', path: 'app/config.py', start_line: 4, end_line: 5, symbol: 'Settings' },
]

const EXAMPLE_ANSWER =
  'Protected routes depend on `verify_token`, which decodes the JWT with the server secret and ' +
  'turns an expired signature into a 401 [S1]. The secret and the 30-minute lifetime come from ' +
  'settings [S2].'

// Landing page ka chalta-phirta example: ek jawab jisme [S1] [S2] pe click karne se neeche woh code
// khulta hai. Sign up se pehle hi samajh aa jaata hai ki cited answer kaisa hota hai; isme data
// banaya hua hai, koi API call nahi.
function AnswerExample() {
  const [active, setActive] = useState<Citation>(EXAMPLE_CITATIONS[0])
  const file = EXAMPLE_FILES[active.path]
  return (
    <figure className="overflow-hidden rounded-xl border border-hairline-strong bg-slate shadow-2xl shadow-black/40">
      <div className="border-b border-hairline px-5 py-4">
        <p className="text-[15px] font-semibold">Where are access tokens checked?</p>
        <div className="mt-3 text-[15px]">
          <Markdown citations={EXAMPLE_CITATIONS} onCite={setActive} activeCitation={active.id}>
            {EXAMPLE_ANSWER}
          </Markdown>
        </div>
      </div>
      <div className="flex items-baseline justify-between gap-3 border-b border-hairline bg-graphite/60 px-5 py-2 text-[12px]">
        <PathLabel path={active.path} />
        <span className="text-mist-faint">{lineRange(active.start_line, active.end_line)}</span>
      </div>
      <div className="bg-graphite/60">
        <CodeView
          key={active.id}
          code={file.code}
          language="python"
          firstLine={file.firstLine}
          highlight={{ start: active.start_line, end: active.end_line }}
          className="example-reveal"
        />
      </div>
      <figcaption className="sr-only">
        An example answer. Each numbered reference opens the lines it relies on.
      </figcaption>
    </figure>
  )
}

const STEPS = [
  {
    title: 'Paste a GitHub link',
    text: 'Any public repository. Gitlas downloads one snapshot of the default branch and never runs its code.',
  },
  {
    title: 'Gitlas reads it',
    text: 'Dependencies, build output and secrets files are skipped. The rest is split along functions, classes and headings, then indexed.',
  },
  {
    title: 'Read, search and ask',
    text: 'Read the wiki written for it, follow its imports on the map, find code by name or by meaning, and ask questions answered with file and line references.',
  },
]

const READS = [
  'Public GitHub repositories only, one snapshot of the default branch at its latest commit. No GitHub connection or write permission is needed.',
  'Gitlas reads the files; it never installs or runs the repository’s code. Maps and architecture come from import statements it can parse, not from running the app.',
  'Dependencies, build output, binaries and anything that looks like a secrets file are skipped, and secret-looking values in other files are redacted before indexing.',
  'Your repositories, conversations and notes are private to your account. Wikis describe public code, so anyone with the link can read them.',
]

const FAQ = [
  {
    question: 'Which repositories can I index?',
    answer: 'Public GitHub repositories. Paste a link or owner/name; branches and file links work too.',
  },
  {
    question: 'Which languages does the map understand?',
    answer: 'Imports in Python, JavaScript and TypeScript. Search, the file explorer and the assistant work on every indexed file.',
  },
  {
    question: 'Does Impact prove that a change will break something?',
    answer: 'No. It lists the files that import the one you picked, directly or through others. Treat each one as a lead to check, along with things imports don’t show, such as config or runtime lookups.',
  },
  {
    question: 'How many repositories can I add?',
    answer: 'Each account has a small limit, shown on your dashboard. Deleting a repository frees its place.',
  },
  {
    question: 'What happens when the repository changes?',
    answer: 'Re-index it from its overview. Gitlas reads the latest commit, and the guide and wiki say when they were written for an older one.',
  },
]

const FEATURES = [
  {
    icon: FileSearch,
    title: 'Three ways to search',
    text: 'Keyword search for exact names, semantic search for “the code that retries failed uploads”, and a hybrid of both.',
  },
  {
    icon: MessageSquareText,
    title: 'Answers that show their sources',
    text: 'Each claim links to the lines behind it. When the indexed code doesn’t settle a question, the answer says so.',
  },
  {
    icon: ScrollText,
    title: 'A guide for newcomers',
    text: 'A short tour of what the project does, how it’s organized and where to start reading, with references.',
  },
  {
    icon: Waypoints,
    title: 'A map you can read both ways',
    text: 'Pick a file to see what it imports and what imports it, then switch to Impact: every file a change could reach, direct or further down the chain, with the tests to rerun.',
  },
  {
    icon: Network,
    title: 'Architecture from imports',
    text: 'Which files everything depends on and how folders connect, worked out by parsing the code rather than guessing.',
  },
  {
    icon: Boxes,
    title: 'Insights at a glance',
    text: 'Languages, entry points, scripts, dependencies, tests and CI, collected while indexing.',
  },
  {
    icon: NotebookPen,
    title: 'Your notes alongside',
    text: 'Keep notes next to each repository while you learn your way around it.',
  },
]

// Public front page ("/"): product kya karta hai, cited answer ka example, wiki kholne ka box,
// kaise kaam karta hai, features, aur neeche API/DB ka live status. Signed in ho toh buttons seedha
// repos pe le jaate hain.
export function Landing() {
  const { user } = useAuth()
  return (
    <div className="page-glow min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/" aria-label="Gitlas home">
          <Wordmark />
        </Link>
        <nav className="flex items-center gap-2">
          {user ? (
            <ButtonLink to="/repos" variant="primary">
              Open your repositories
            </ButtonLink>
          ) : (
            <>
              {/* Phones hide this one: the hero right below has its own Sign in button. */}
              <span className="hidden sm:block">
                <ButtonLink to="/sign-in" variant="ghost">
                  Sign in
                </ButtonLink>
              </span>
              <ButtonLink to="/sign-up" variant="primary">
                Create an account
              </ButtonLink>
            </>
          )}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6">
        <section className="grid grid-cols-1 items-center gap-12 pt-10 pb-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:pt-16">
          <div>
            <h1 className="text-[2.6rem] leading-[1.08] font-semibold tracking-tight sm:text-[3.25rem]">
              Ask a codebase. Get answers that point to the lines.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-mist-muted">
              Gitlas is an atlas for Git. It indexes a public GitHub repository so you can search it
              by name or by meaning and ask questions about it. Every answer cites the files and
              lines it relied on, and says plainly when the code doesn&apos;t settle the question.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink to={user ? '/repos/new' : '/sign-up'} variant="primary" className="h-10 px-5">
                Index a repository
              </ButtonLink>
              {!user && (
                <ButtonLink to="/sign-in" className="h-10 px-5">
                  Sign in
                </ButtonLink>
              )}
            </div>
            <p className="mt-6 text-[13px] text-mist-faint">
              Try the references in the example: each number opens the code behind the sentence.
            </p>
          </div>
          <AnswerExample />
        </section>

        <section className="border-t border-hairline py-16">
          <h2 className="text-xl">Read a repository&apos;s wiki</h2>
          <p className="mt-3 mb-6 max-w-2xl text-[15px] text-mist-muted">
            Gitlas writes a wiki for the repositories it indexes: linked pages that explain how
            each one works, with diagrams where they help and references to the lines they
            describe. Anyone can read them, no account needed.
          </p>
          <WikiFinder />
          <RecentWikis />
        </section>

        <section className="border-t border-hairline py-16">
          <h2 className="text-xl">How it works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="font-mono text-[13px] text-mist-faint">{index + 1}</span>
                <h3 className="mt-2 text-base">{step.title}</h3>
                <p className="mt-2 text-[15px] text-mist-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-t border-hairline py-16">
          <h2 className="text-xl">What you can do with an indexed repository</h2>
          <ul className="mt-8 grid gap-x-10 gap-y-9 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="flex gap-4">
                <feature.icon className="mt-0.5 size-5 shrink-0 text-mist-faint" aria-hidden="true" />
                <div>
                  <h3 className="text-base">{feature.title}</h3>
                  <p className="mt-1.5 text-[15px] text-mist-muted">{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="grid gap-12 border-t border-hairline py-16 lg:grid-cols-2">
          <div>
            <h2 className="text-xl">What Gitlas reads</h2>
            <p className="mt-3 text-[15px] text-mist-muted">Public source. Nothing runs.</p>
            <ul className="mt-6 space-y-4">
              {READS.map((line) => (
                <li key={line} className="flex gap-3 text-[15px] text-mist-muted">
                  <span className="mt-2.5 size-1 shrink-0 rounded-full bg-mist-faint" aria-hidden="true" />
                  {line}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-xl">Questions</h2>
            <div className="mt-5 divide-y divide-hairline border-y border-hairline">
              {FAQ.map((item) => (
                <details key={item.question} className="group py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] [&::-webkit-details-marker]:hidden">
                    {item.question}
                    <span className="text-mist-faint transition-transform group-open:rotate-45" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className="mt-2 text-[15px] text-mist-muted">{item.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-hairline px-6 py-8">
        <p className="text-[13px] text-mist-faint">
          Public repositories only. Gitlas reads code; it never runs it.
        </p>
        <SystemStatus />
      </footer>
    </div>
  )
}
