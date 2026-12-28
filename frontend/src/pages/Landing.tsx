/**
 * The public front page. It explains Gitlas with one real repository, pallets/flask: its
 * map, answers about it, what an edit in it reaches, and its wiki. Each part of the page
 * is a file in landing/.
 */
import { ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { Wordmark } from '../components/Logo'
import { SystemStatus } from '../components/SystemStatus'
import { ThemeToggle } from '../components/ThemeToggle'
import { ExampleWikis, WikiFinder } from '../components/WikiFinder'
import { ButtonLink } from '../components/ui'
import { useAuth } from '../lib/auth'
import { Answers } from './landing/Answers'
import { Destination } from './landing/Destination'
import { COMMIT, flaskSource } from './landing/flask'
import { Hero } from './landing/Hero'
import { Impact } from './landing/Impact'
import { Insets } from './landing/Insets'
import { NotesDemo } from './landing/NotesDemo'
import { Heading, Section } from './landing/Section'
import { WikiSample } from './landing/WikiSample'
import { Workspace } from './landing/Workspace'
import type { WorkspaceState } from './landing/Workspace'

const LINKS = [
  { href: '#map', label: 'Map' },
  { href: '#answers', label: 'Answers' },
  { href: '#impact', label: 'Impact' },
  { href: '#notes', label: 'Notes' },
  { href: '#wikis', label: 'Wikis' },
  { href: '#questions', label: 'Questions' },
]

const FAQ = [
  {
    question: 'What does Gitlas read?',
    answer: 'The files on the default branch and, if you open Time travel, up to seven past versions of them. It never installs or runs the project. Binaries and secrets files are skipped, and values that look like secrets are redacted before indexing. Your conversations and notes stay private to your account.',
  },
  {
    question: 'Which repositories can I index?',
    answer: 'Public GitHub repositories. Paste a link or owner/name; branches and file links work too.',
  },
  {
    question: 'Which languages does the map understand?',
    answer: 'Imports in Python, JavaScript, TypeScript, Java, C and C++. Search, the file explorer and the assistant work on every indexed file.',
  },
  {
    question: 'Does Impact prove that a change will break something?',
    answer: 'No. It lists the files that import the one you picked, directly or through others. Treat each one as a lead to check, along with things imports don’t show, such as config or runtime lookups.',
  },
  {
    question: 'Is it free?',
    answer: 'Yes, all of it. There is no paid plan. Each account has a limit on repositories and on questions a day, shown on your dashboard, because the AI models run on free tiers that everyone shares. Deleting a repository frees its place.',
  },
  {
    question: 'What happens when the repository changes?',
    answer: 'Re-index it from its overview. Gitlas reads the latest commit, and the guide and wiki say when they were written for an older one.',
  },
]

// Page thoda bhi scroll hua hai ya nahi. Upar ki bar isi se apna background dikhati hai.
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  return scrolled
}

// Upar chipki rehne wali bar: logo, section links, theme aur account ke buttons. Pehli screen pe
// aar-paar dikhti hai taaki map poori screen le sake; scroll karte hi background aa jaata hai.
function TopBar() {
  const { user } = useAuth()
  const scrolled = useScrolled()
  return (
    <header
      className={`fixed inset-x-0 top-0 z-30 border-b px-5 transition-colors duration-200 sm:px-8 ${
        scrolled ? 'border-line bg-canvas/90 backdrop-blur-md' : 'border-transparent'
      }`}
    >
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-8">
        <Link to="/" aria-label="Gitlas home">
          <Wordmark />
        </Link>
        <nav aria-label="On this page" className="hidden gap-6 text-[14px] text-ink-muted md:flex">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="hover:text-ink">
              {link.label}
            </a>
          ))}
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

// Footer ka ek column: title aur uske neeche links.
function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="font-medium text-ink">{title}</p>
      <div className="mt-3 flex flex-col items-start gap-2">{children}</div>
    </div>
  )
}

// Page ka ant: links, services ki haalat, aur Flask ka credit. Page pe Flask ka code dikhta hai,
// isliye uska licence batana zaroori hai.
function Footer() {
  const { user } = useAuth()
  const outside = { target: '_blank', rel: 'noreferrer noopener' }
  return (
    <footer className="border-t border-line px-5 py-14 text-[14px] text-ink-muted sm:px-8">
      <div className="mx-auto grid max-w-[1240px] gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.8fr_0.8fr_1.6fr]">
        <div>
          <Wordmark />
          <p className="mt-3">An atlas for your Git.</p>
          <div className="mt-6">
            <SystemStatus />
          </div>
        </div>
        <FooterColumn title="On this page">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="hover:text-ink">
              {link.label}
            </a>
          ))}
        </FooterColumn>
        <FooterColumn title="Your account">
          <Link to={user ? '/repos' : '/sign-up'} className="hover:text-ink">
            {user ? 'Your repositories' : 'Sign up'}
          </Link>
          <Link to={user ? '/repos/new' : '/sign-in'} className="hover:text-ink">
            {user ? 'Add a repository' : 'Sign in'}
          </Link>
        </FooterColumn>
        <FooterColumn title="The example">
          <p className="max-w-[24rem]">
            The maps, answers and code on this page come from{' '}
            <a href="https://github.com/pallets/flask" {...outside} className="text-ink underline underline-offset-4">
              Flask
            </a>{' '}
            at {COMMIT}; the note is an example. Flask is made by the Pallets project and shared under the{' '}
            <a href={flaskSource('LICENSE.txt')} {...outside} className="text-ink underline underline-offset-4">
              BSD-3-Clause licence
            </a>
            . Gitlas isn’t connected to it.
          </p>
        </FooterColumn>
      </div>
    </footer>
  )
}

// Public front page ("/"). Pehli screen, phir app khud (Flask pe khula hua), cited jawab, impact,
// baaki pages, wikis, sawaal aur aakhri form. `workspace` yahan isliye rehta hai ki page ke doosre
// maps pe chuni file bhi usi window mein khul sake.
export function Landing() {
  const [workspace, setWorkspace] = useState<WorkspaceState>({
    page: 'map',
    path: 'src/flask/app.py',
    view: 'dependencies',
    show: null,
  })

  // Kisi file ko workspace mein kholta hai aur page ko wahan tak le jaata hai.
  function openOnMap(path: string, view: WorkspaceState['view']) {
    setWorkspace({ page: 'map', path, view, show: null })
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById('workspace')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' })
  }

  return (
    <div className="min-h-dvh">
      <TopBar />
      <main>
        <Hero onOpen={(path) => openOnMap(path, 'dependencies')} />

        <section id="map" className="px-5 pt-20 pb-24 sm:px-8 md:pt-28 md:pb-32">
          <div className="mx-auto max-w-[1240px]">
            <Heading title="This is Flask. Click anything.">
              Not a recording: it’s the map you get for your own repository. Pick a file to see
              what it imports and what imports it, or open Architecture for the whole project on
              one page.
            </Heading>
          </div>
          <div className="mx-auto mt-12 max-w-[1400px]">
            <Workspace state={workspace} onChange={(changes) => setWorkspace((now) => ({ ...now, ...changes }))} />
          </div>
        </section>

        <div data-theme="dark" className="bg-sea text-ink">
          <Section id="answers">
            <Heading title="Answers you can check.">
              Each number opens the lines behind that sentence. When the indexed code doesn’t
              settle a question, Gitlas says so.
            </Heading>
            <div className="mt-14">
              <Answers />
            </div>
            <p className="mt-8 text-[13.5px] text-ink-faint">
              Gitlas’s answers about Flask at {COMMIT}, cut for length.
            </p>
          </Section>
        </div>

        <Section id="impact" className="bg-sea">
          <Impact onOpen={(path) => openOnMap(path, 'impact')} />
        </Section>

        <Section>
          <Heading title="What else is in the atlas.">
            Every repository you add gets these pages too.
          </Heading>
          <div className="mt-12">
            <Insets />
          </div>
        </Section>

        <Section id="notes" className="border-t border-line">
          <Heading title="Notes that know the code.">
            Write plain text. Gitlas marks the files you name, lists your questions and counts your
            to-dos. Only you can see your notes.
          </Heading>
          <div className="mt-12">
            <NotesDemo />
          </div>
        </Section>

        <Section id="wikis" className="border-y border-line bg-raised/50">
          <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
            <div>
              <Heading title="Read a wiki, no account needed.">
                Your wikis are private until you share them. Then anyone with the link can read
                them.
              </Heading>
              <div className="mt-8">
                <WikiFinder />
              </div>
            </div>
            <WikiSample />
          </div>
          <ExampleWikis />
        </Section>

        <Section id="questions">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] lg:gap-20">
            <Heading title="Before you start." />
            <div className="border-t border-ink">
              {FAQ.map((item) => (
                <details key={item.question} className="group border-b border-line py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-medium [&::-webkit-details-marker]:hidden">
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

        <Destination />
      </main>
      <Footer />
    </div>
  )
}
