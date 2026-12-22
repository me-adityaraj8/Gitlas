/**
 * The public front page. Its examples really work: a map to click through, a
 * change to trace, and an answer whose references open the cited lines.
 */
import { ArrowRight, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'

import { CodeView } from '../components/CodeView'
import { ContourArt } from '../components/ContourArt'
import { Wordmark } from '../components/Logo'
import { ImpactDemo, MapDemo } from '../components/MapDemo'
import { Markdown } from '../components/Markdown'
import { SystemStatus } from '../components/SystemStatus'
import { ThemeToggle } from '../components/ThemeToggle'
import { RecentWikis, WikiFinder } from '../components/WikiFinder'
import { Button, ButtonLink, PathLabel } from '../components/ui'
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

// Landing page ka chalta-phirta example: left mein jawab, right mein code. [S1] [S2] pe click karne
// se right mein wahi lines khulti hain. Data banaya hua hai, koi API call nahi.
function AnswerExample() {
  const [active, setActive] = useState<Citation>(EXAMPLE_CITATIONS[0])
  const file = EXAMPLE_FILES[active.path]
  return (
    <figure className="grid overflow-hidden rounded-xl border border-line-strong bg-panel lg:grid-cols-2">
      <div className="p-6 md:p-9">
        <p className="text-[19px] font-semibold tracking-tight">Where are access tokens checked?</p>
        <div className="mt-4 text-[16px]">
          <Markdown citations={EXAMPLE_CITATIONS} onCite={setActive} activeCitation={active.id}>
            {EXAMPLE_ANSWER}
          </Markdown>
        </div>
        <p className="mt-6 text-[13px] text-ink-faint">Choose a number to open its lines.</p>
      </div>
      <div className="min-w-0 border-t border-line bg-canvas lg:border-t-0 lg:border-l">
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3 text-[12px]">
          <PathLabel path={active.path} />
          <span className="text-ink-faint">{lineRange(active.start_line, active.end_line)}</span>
        </div>
        <CodeView
          key={active.id}
          code={file.code}
          language="python"
          firstLine={file.firstLine}
          highlight={{ start: active.start_line, end: active.end_line }}
          className="min-h-52"
        />
      </div>
      <figcaption className="sr-only">
        An example answer. Each numbered reference opens the lines it relies on.
      </figcaption>
    </figure>
  )
}

const INCLUDED = [
  {
    title: 'Map',
    text: 'Every import, drawn by folder. Drag cards, close the folders you don’t need, or show a single category such as routes or tests.',
  },
  {
    title: 'Explain',
    text: 'Ask about the file you picked in a panel beside the map, without losing your place.',
  },
  {
    title: 'Search',
    text: 'By exact name, by meaning, or both together when you only half remember it.',
  },
  {
    title: 'Wiki',
    text: 'Linked pages about how the project works, with diagrams and line references.',
  },
  {
    title: 'Newcomer’s guide',
    text: 'What the project does, where to start reading, and which files to leave for later.',
  },
  {
    title: 'Notes',
    text: 'Write down what you learn next to the code. Only your account can see them.',
  },
]

const FAQ = [
  {
    question: 'What does Gitlas read?',
    answer: 'The files on the default branch. It never installs or runs the project. Binaries and secrets files are skipped, and values that look like secrets are redacted before indexing. Your conversations and notes stay private to your account.',
  },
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

// Landing page ka ek section: beech mein 1240px ka content aur ek jaisi spacing.
function Section({ id, className = '', children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-14 px-5 py-20 sm:px-8 md:py-28 ${className}`}>
      <div className="mx-auto max-w-[1240px]">{children}</div>
    </section>
  )
}

// Section ki headline aur uske neeche ek chhota paragraph.
function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h2 className="headline max-w-[38rem]">{title}</h2>
      {children && <p className="mt-4 max-w-[35rem] text-[17px] leading-relaxed text-ink-muted">{children}</p>}
    </div>
  )
}

// Repo ka link daalne ka box, hero aur page ke end mein. Link ko "Add repository" page tak le jaata
// hai; signed out ho toh beech mein sign up aata hai aur uske baad link wahin bhara hua milta hai.
function StartForm({ id }: { id: string }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [value, setValue] = useState('')

  // Khaali box pe bhi chalta hai: tab bas form wala page khulta hai.
  function submit(event: FormEvent) {
    event.preventDefault()
    const link = value.trim()
    const target = link ? `/repos/new?url=${encodeURIComponent(link)}` : '/repos/new'
    navigate(user ? target : `/sign-up?next=${encodeURIComponent(target)}`)
  }

  return (
    <form
      onSubmit={submit}
      className="flex w-full max-w-[32rem] items-center rounded-xl border border-line-strong bg-panel p-1.5 shadow-[0_10px_30px_-18px_rgb(7_23_27/0.4)] focus-within:border-ink-faint"
    >
      <label htmlFor={id} className="sr-only">
        GitHub repository to map
      </label>
      <input
        id={id}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="github.com/owner/name"
        autoComplete="off"
        spellCheck={false}
        className="h-10 min-w-0 flex-1 bg-transparent px-3 text-[15px] placeholder:text-ink-faint focus-visible:outline-none"
      />
      <Button type="submit" variant="primary" className="h-10 px-4">
        Map it
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
    </form>
  )
}

// Upar chipki rehne wali patli bar: logo, section links, theme aur account ke buttons.
function TopBar() {
  const { user } = useAuth()
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 px-5 backdrop-blur-md sm:px-8">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-8">
        <Link to="/" aria-label="Gitlas home">
          <Wordmark />
        </Link>
        <nav aria-label="On this page" className="hidden gap-6 text-[14px] text-ink-muted md:flex">
          <a href="#answers" className="hover:text-ink">Answers</a>
          <a href="#impact" className="hover:text-ink">Impact</a>
          <a href="#wikis" className="hover:text-ink">Wikis</a>
          <a href="#questions" className="hover:text-ink">Questions</a>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          {!user && (
            <ButtonLink to="/sign-in" variant="ghost" className="max-sm:hidden">
              Sign in
            </ButtonLink>
          )}
          <ButtonLink to={user ? '/repos' : '/sign-up'} variant="primary" className="ml-1">
            {user ? 'Your repositories' : 'Sign up'}
          </ButtonLink>
        </div>
      </div>
    </header>
  )
}

// Public front page ("/"). Pehli screen pe hi chalta hua map hai; phir cited answers, impact, kya
// kya milta hai, wikis, sawaal, aur aakhri form.
export function Landing() {
  return (
    <div className="min-h-dvh">
      <TopBar />
      <main>
        <section className="relative overflow-hidden px-5 pt-16 pb-20 sm:px-8 md:pt-24 md:pb-28">
          <ContourArt className="opacity-55 [mask-image:linear-gradient(to_bottom,black_45%,transparent)]" />
          <div className="relative mx-auto max-w-[1240px]">
            <div className="grid items-end gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <h1 className="display">Know your way around any codebase.</h1>
              <div>
                <p className="max-w-[32rem] text-[18px] leading-relaxed text-ink-muted">
                  Gitlas turns a public GitHub repository into a map of how its files connect, and
                  answers questions with the exact lines behind them.
                </p>
                <div className="mt-6">
                  <StartForm id="start-top" />
                </div>
                <p className="mt-3 text-[13px] text-ink-faint">Free to use. Gitlas never runs the code it reads.</p>
              </div>
            </div>
            <div className="mt-14 md:mt-16">
              <MapDemo />
            </div>
          </div>
        </section>

        <div data-theme="dark" className="border-y border-line bg-canvas text-ink">
          <Section id="answers">
            <Heading title="Answers you can check.">
              Each number opens the lines behind that sentence. When the indexed code doesn&apos;t
              settle a question, Gitlas says so.
            </Heading>
            <div className="mt-12">
              <AnswerExample />
            </div>
          </Section>
        </div>

        <Section id="impact">
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-20">
            <div>
              <Heading title="See how far an edit reaches.">
                Gitlas follows imports backwards from the file you change, and points out the tests
                worth running again.
              </Heading>
              <p className="mt-5 max-w-[35rem] text-[15px] text-ink-faint">
                Imports tell you where to look. They can&apos;t tell you that something will fail.
              </p>
            </div>
            <ImpactDemo />
          </div>
        </Section>

        <Section className="border-t border-line">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] lg:gap-20">
            <Heading title="What’s in the atlas." />
            <dl className="border-t border-ink">
              {INCLUDED.map((item) => (
                <div key={item.title} className="grid gap-x-8 gap-y-1 border-b border-line py-5 sm:grid-cols-[11rem_1fr]">
                  <dt className="text-[17px] font-semibold tracking-tight">{item.title}</dt>
                  <dd className="text-[15px] text-ink-muted">{item.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Section>

        <Section id="wikis" className="border-y border-line bg-raised/50">
          <Heading title="Read a wiki, no account needed.">
            Wikis describe public code, so anyone with the link can open them.
          </Heading>
          <div className="mt-8">
            <WikiFinder />
            <RecentWikis />
          </div>
        </Section>

        <Section id="questions">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] lg:gap-20">
            <Heading title="Before you start." />
            <div className="border-t border-ink">
              {FAQ.map((item) => (
                <details key={item.question} className="group border-b border-line py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                    {item.question}
                    <ChevronDown
                      className="size-4 shrink-0 text-ink-faint transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="mt-3 max-w-prose text-[15px] text-ink-muted">{item.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </Section>

        <section data-theme="dark" className="relative overflow-hidden border-y border-line bg-canvas px-5 py-24 text-ink sm:px-8 md:py-32">
          <ContourArt />
          <div className="relative mx-auto grid max-w-[1240px] items-end gap-8 lg:grid-cols-2 lg:gap-16">
            <h2 className="headline">Pick a repository you&apos;ve been meaning to understand.</h2>
            <StartForm id="start-bottom" />
          </div>
        </section>
      </main>

      <footer className="px-5 py-8 sm:px-8">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-4 text-[13px] text-ink-muted">
          <div className="flex items-center gap-4">
            <Wordmark />
            <p>An atlas for Git.</p>
          </div>
          <SystemStatus />
        </div>
      </footer>
    </div>
  )
}
