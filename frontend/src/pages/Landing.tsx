/**
 * The public front page. Its examples really work: a map to click through, a
 * change to trace, and an answer whose references open the cited lines.
 */
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  FileSearch,
  Link2,
  MessageSquareText,
  NotebookPen,
  Waypoints,
} from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { CodeView } from '../components/CodeView'
import { Logo, Wordmark } from '../components/Logo'
import { ImpactDemo, MapDemo } from '../components/MapDemo'
import { Markdown } from '../components/Markdown'
import { PixelIcon } from '../components/PixelIcon'
import type { PixelDrawing } from '../components/PixelIcon'
import { SystemStatus } from '../components/SystemStatus'
import { TerrainArt } from '../components/TerrainArt'
import { RecentWikis, WikiFinder } from '../components/WikiFinder'
import { ButtonLink, PathLabel } from '../components/ui'
import { useAuth } from '../lib/auth'
import { lineRange } from '../lib/format'
import { buttonClass } from '../lib/styles'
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
    <figure className="overflow-hidden rounded-[20px] border border-hairline-strong bg-slate">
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

const FACTS = [
  { label: 'Input', value: 'Public GitHub repository' },
  { label: 'Maps', value: 'Python, JavaScript, TypeScript' },
  { label: 'Output', value: 'Map, wiki, cited answers' },
]

const STEPS = [
  {
    icon: Link2,
    title: 'Paste a GitHub link',
    text: 'Any public repository. Gitlas takes one snapshot of the default branch; there is no GitHub account to connect.',
  },
  {
    icon: FileSearch,
    title: 'Gitlas indexes it',
    text: 'Dependencies, build output and secrets files are skipped. The rest is split along functions, classes and headings.',
  },
  {
    icon: Waypoints,
    title: 'Pick a direction',
    text: 'Follow imports on the map, search by name or by meaning, read the wiki, or just ask.',
  },
]

const BASICS = [
  {
    title: 'Search three ways',
    text: 'By exact name, by meaning, or both at once when you only half remember it.',
  },
  {
    title: 'Follow imports either way',
    text: 'What a file needs is on its right. Whatever needs that file is on its left.',
  },
  {
    title: 'Keep notes as you go',
    text: 'Write down what you learn next to the repository, private to your account.',
  },
]

const USES: { icon: PixelDrawing; title: string; text: string }[] = [
  {
    icon: 'compass',
    title: 'Your first week on a team',
    text: 'Read the newcomer’s guide, then start from the files everything else depends on.',
  },
  {
    icon: 'pin',
    title: 'Before you touch shared code',
    text: 'List every file a change could reach, and the tests among them worth running again.',
  },
  {
    icon: 'lens',
    title: 'Studying open source',
    text: 'Ask how a library does something and land on the exact lines that do it.',
  },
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

// Landing page ka ek section: poori chaudai ka background, beech mein 1200px ka content, upar patli
// line. Saare sections isi se bante hain taaki spacing ek jaisi rahe.
function Section({
  id,
  className = '',
  children,
}: {
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`scroll-mt-4 border-t border-hairline px-6 py-20 md:py-32 ${className}`}>
      <div className="mx-auto max-w-[1200px]">{children}</div>
    </section>
  )
}

// Section ka heading: chhota gold label, badi headline, aur neeche ek paragraph.
function Heading({ label, title, children }: { label: string; title: string; children?: ReactNode }) {
  return (
    <div className="max-w-[34rem]">
      <p className="eyebrow">{label}</p>
      <h2 className="display mt-4">{title}</h2>
      {children && <p className="mt-5 text-[17px] leading-[1.65] text-mist-muted md:text-[19px]">{children}</p>}
    </div>
  )
}

// Hero ke upar ki bar: boxed logo, beech mein section links, right mein account ke buttons.
function TopBar() {
  const { user } = useAuth()
  return (
    <header className="absolute inset-x-0 top-0 z-10 mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-4 md:px-6">
      <Link
        to="/"
        aria-label="Gitlas home"
        className="rounded-[13px] border border-hairline-strong bg-graphite/80 px-3 py-2.5"
      >
        <Wordmark />
      </Link>
      <nav
        aria-label="On this page"
        className="absolute left-1/2 hidden -translate-x-1/2 gap-7 text-[14px] font-medium text-mist-muted md:flex"
      >
        <a href="#map" className="hover:text-mist">Map</a>
        <a href="#how-it-works" className="hover:text-mist">How it works</a>
        <a href="#wikis" className="hover:text-mist">Wikis</a>
      </nav>
      <div className="flex items-center gap-2">
        {!user && (
          <Link to="/sign-in" className="hidden px-4 py-2 text-[14px] font-semibold sm:block">
            Sign in
          </Link>
        )}
        <ButtonLink to={user ? '/repos' : '/sign-up'} variant="primary" className="rounded-full px-5">
          {user ? 'Your repositories' : 'Create an account'}
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </ButtonLink>
      </div>
    </header>
  )
}

// Pehli screen: contour map ki pixel art ke upar headline aur do buttons, neeche teen chhote facts.
function Hero() {
  const { user } = useAuth()
  return (
    <section className="relative flex min-h-[46rem] flex-col overflow-hidden md:h-[91dvh] md:max-h-[60rem]">
      <TerrainArt route />
      <div
        className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(8_7_6/0.75),transparent_22%,transparent_70%,rgb(8_7_6/0.9)),linear-gradient(to_right,rgb(8_7_6/0.95),rgb(8_7_6/0.75)_35%,transparent_65%)]"
        aria-hidden="true"
      />
      <TopBar />
      <div className="relative mx-auto mt-auto w-full max-w-[1200px] px-6 pt-32 xl:px-0">
        <h1 className="display max-w-[35rem]">Every repository deserves an atlas.</h1>
        <p className="mt-5 max-w-[27rem] text-[16px] leading-[1.6] text-mist">
          Gitlas charts a public GitHub repository: how its files connect, what a change could
          reach, and answers that point to the exact lines.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink to={user ? '/repos/new' : '/sign-up'} variant="primary" className="h-[45px] px-[18px]">
            Index a repository
            <ArrowRight className="size-4" aria-hidden="true" />
          </ButtonLink>
          <a href="#map" className={buttonClass('secondary', 'h-[45px] px-[18px]')}>
            Click through a map
            <ArrowDown className="size-4" aria-hidden="true" />
          </a>
        </div>
        <p className="mt-4 text-[13px] text-mist-muted">Free to use. Gitlas never runs the code it reads.</p>
        <dl className="mt-14 grid border-t border-highlight/20 font-mono text-[12px] md:grid-cols-3 md:divide-x md:divide-highlight/20">
          {FACTS.map((fact) => (
            <div key={fact.label} className="flex gap-2.5 py-2.5 md:justify-center md:py-3.5">
              <dt className="text-mist-faint">{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

// Sabse neeche: links, live status aur contour lines se kata hua bada "Gitlas".
function Footer() {
  return (
    <footer className="overflow-hidden border-t border-hairline px-6 pt-14">
      <div className="mx-auto grid max-w-[1200px] gap-10 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <Wordmark />
          <p className="mt-4 max-w-64 text-[13px] text-mist-muted">
            An atlas for Git. Public repositories only; Gitlas reads code and never runs it.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-col items-start gap-3 text-[13px] text-mist-muted">
          <h2 className="text-[13px]">Explore</h2>
          <a href="#map" className="hover:text-mist">Example map</a>
          <a href="#how-it-works" className="hover:text-mist">How it works</a>
          <a href="#wikis" className="hover:text-mist">Wikis</a>
          <a href="#questions" className="hover:text-mist">Questions</a>
        </nav>
        <div>
          <h2 className="mb-3 text-[13px]">Status</h2>
          <SystemStatus />
        </div>
      </div>
      <div className="mt-20 flex flex-col items-center" aria-hidden="true">
        <Logo className="size-12 -rotate-6 text-highlight" />
        <p className="contour-word -mb-[0.12em] pr-[0.06em] select-none">Gitlas</p>
      </div>
    </footer>
  )
}

// Public front page ("/"): hero, chalta hua map, kaise kaam karta hai, impact ka example, cited
// answer ka example, kab kaam aata hai, kya padha jaata hai, wikis, sawaal, aur aakhri bulawa.
// Signed in ho toh buttons seedha repos pe le jaate hain.
export function Landing() {
  const { user } = useAuth()
  return (
    <div className="min-h-dvh overflow-x-clip bg-black">
      <main>
        <Hero />

        <Section id="map">
          <Heading label="The map" title="Read the shape before the code.">
            A folder tree shows where files live, not how they work together. The map draws the
            imports, so you can see which files matter first.
          </Heading>
          <div className="relative mt-14">
            <PixelIcon name="map" className="absolute -top-8 right-6 z-10 hidden w-16 rotate-6 sm:block" />
            <MapDemo />
          </div>
          <ul className="mt-9 grid gap-8 md:grid-cols-3 md:gap-14">
            {BASICS.map((item) => (
              <li key={item.title} className="border-t border-hairline-strong pt-5">
                <h3 className="text-[18px] font-medium">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-[1.65] text-mist-muted">{item.text}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="how-it-works" className="bg-[#090806]">
          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-6">
            <Heading label="How it works" title="One link is all it needs.">
              Nothing to install, and nothing to set up in the repository.
            </Heading>
            <ol className="divide-y divide-hairline-strong border-y border-hairline-strong">
              {STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-5 py-5">
                  <span className="flex h-[34px] w-[56px] shrink-0 items-center justify-center gap-2 rounded-md border border-hairline-strong font-mono text-[12px] text-highlight">
                    {index + 1}
                    <step.icon className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[18px] font-medium">{step.title}</h3>
                    <p className="mt-1.5 text-[15px] leading-[1.65] text-mist-muted">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </Section>

        <Section className="bg-[#0f0b04]">
          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-6">
            <div>
              <Heading label="Impact" title="Know the reach of an edit.">
                In this example, two route files import the catalog. The app and a test sit
                further along the chain. Choose another file and watch the list change.
              </Heading>
              <p className="mt-8 max-w-md border-l border-highlight/40 pl-3 text-[14px] text-mist-muted">
                Imports tell you where to look. They can&apos;t tell you that something will fail.
              </p>
            </div>
            <ImpactDemo />
          </div>
        </Section>

        <Section>
          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-24">
            <div className="min-w-0 max-lg:order-2">
              <AnswerExample />
            </div>
            <div>
              <Heading label="Cited answers" title="Ask, then check the source.">
                Each number in an answer opens the lines behind that sentence. When the indexed code
                doesn&apos;t settle a question, Gitlas says so.
              </Heading>
              <p className="mt-6 flex items-center gap-2 text-[14px] font-semibold text-highlight">
                <MessageSquareText className="size-4" aria-hidden="true" />
                Try the numbers in the example
              </p>
            </div>
          </div>
        </Section>

        <Section className="bg-[#090806]">
          <Heading label="Good moments for it" title="When the code is new to you." />
          <ul className="mt-10 grid gap-4 md:grid-cols-3">
            {USES.map((use) => (
              <li key={use.title} className="rounded-[18px] border border-hairline-strong bg-slate p-6">
                <div className="dot-grid grid h-[104px] place-items-center [background-size:7px_7px]">
                  <PixelIcon name={use.icon} className="h-[72px]" />
                </div>
                <h3 className="mt-6 text-[18px] font-medium">{use.title}</h3>
                <p className="mt-2 text-[15px] leading-[1.65] text-mist-muted">{use.text}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section className="bg-[#0a0804]">
          <div className="grid items-center gap-12 lg:grid-cols-[0.8fr_1fr] lg:gap-32">
            <div className="relative grid h-72 place-items-center overflow-hidden rounded-[20px] border border-hairline-strong">
              <TerrainArt seed={31} />
              <PixelIcon name="map" className="relative w-36" />
            </div>
            <div>
              <Heading label="What it reads" title="Public source. Nothing runs.">
                Gitlas reads the files and never installs or starts the project. Binaries and secrets
                files are skipped, and values that look like secrets are redacted before indexing.
              </Heading>
              <p className="mt-6 flex max-w-[34rem] gap-3 text-[15px] text-mist-muted">
                <NotebookPen className="mt-1 size-4 shrink-0 text-highlight" aria-hidden="true" />
                Your repositories, conversations and notes stay private to your account. Wikis
                describe public code, so anyone with the link can read them.
              </p>
            </div>
          </div>
        </Section>

        <Section id="wikis">
          <Heading label="Public wikis" title="Start from a finished chapter.">
            Gitlas can write a wiki for a repository it has indexed: linked pages with diagrams and
            line references. Reading one needs no account.
          </Heading>
          <div className="mt-8">
            <WikiFinder />
            <RecentWikis />
          </div>
        </Section>

        <Section id="questions">
          <div className="grid gap-10 lg:grid-cols-[0.75fr_1fr]">
            <Heading label="Questions" title="Good to know first." />
            <div className="divide-y divide-hairline-strong border-y border-hairline-strong">
              {FAQ.map((item) => (
                <details key={item.question} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[14px] font-semibold [&::-webkit-details-marker]:hidden">
                    {item.question}
                    <ChevronDown
                      className="size-4 shrink-0 text-highlight transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="mt-3 max-w-prose text-[15px] text-mist-muted">{item.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </Section>

        <section className="relative overflow-hidden border-t border-hairline px-6 py-32 text-center">
          <TerrainArt seed={18} />
          <div
            className="absolute inset-0 bg-[radial-gradient(45rem_22rem_at_50%_50%,rgb(8_7_6/0.92),rgb(8_7_6/0.35))]"
            aria-hidden="true"
          />
          <div className="relative mx-auto flex max-w-[36rem] flex-col items-center">
            <h2 className="display">Which repository will you chart?</h2>
            <p className="mt-5 text-[17px] text-mist-muted">
              Paste its link, let Gitlas index it, and start with the map.
            </p>
            <ButtonLink
              to={user ? '/repos/new' : '/sign-up'}
              variant="primary"
              className="mt-7 h-[45px] px-[18px]"
            >
              Index a repository
              <ArrowRight className="size-4" aria-hidden="true" />
            </ButtonLink>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  )
}
