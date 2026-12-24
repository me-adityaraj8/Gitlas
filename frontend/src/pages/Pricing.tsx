/**
 * The plans at /pricing, for anyone. Pro can't be bought yet, and the page says so
 * wherever it shows Pro.
 */
import { Check, Minus } from 'lucide-react'
import { useEffect } from 'react'
import type { ReactNode } from 'react'

import { PublicHeader } from '../components/PublicHeader'
import { Questions } from '../components/Questions'
import { ButtonLink } from '../components/ui'
import { useAuth } from '../lib/auth'
import { FREE, PRO, fullNumber } from '../lib/plans'
import { Heading, Section } from './landing/Section'
import { CreditPlanner } from './pricing/CreditPlanner'
import { DepthProfile } from './pricing/DepthProfile'
import { EarlyAccess } from './pricing/EarlyAccess'

type Value = string | boolean | 'planned'
type Row = { name: string; free: Value; pro: Value }

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: 'AI',
    rows: [
      { name: 'Models', free: 'Free models, picked for you', pro: 'You choose: Claude, GPT or Gemini' },
      {
        name: 'Questions and guides',
        free: `${FREE.questionsPerDay} a day`,
        pro: `${fullNumber(PRO.creditsPerMonth)} credits a month, for both`,
      },
      { name: 'Wikis', free: `${FREE.wikisPerMonth} a month`, pro: 'From the same credits' },
    ],
  },
  {
    title: 'Repositories',
    rows: [
      { name: 'How many you can add', free: `${FREE.repositories}`, pro: `${PRO.repositories}` },
      {
        name: 'Files in each',
        free: fullNumber(FREE.filesPerRepository),
        pro: fullNumber(PRO.filesPerRepository),
      },
      { name: 'Code in each', free: `${FREE.mbPerRepository} MB`, pro: `${PRO.mbPerRepository} MB` },
      { name: 'Code in total', free: `${FREE.mbStored} MB`, pro: `${PRO.mbStored} MB` },
    ],
  },
  {
    title: 'Features',
    rows: [
      { name: 'Map, impact and architecture', free: true, pro: true },
      { name: 'Files and keyword search', free: true, pro: true },
      { name: 'Notes and shared wikis', free: true, pro: true },
      { name: 'Search by meaning', free: false, pro: 'planned' },
      { name: 'Compare two models’ answers', free: false, pro: 'planned' },
      { name: 'See which files a pull request could break', free: false, pro: 'planned' },
      { name: 'Re-index when the code changes', free: false, pro: 'planned' },
      { name: 'Export a wiki as Markdown or PDF', free: false, pro: 'planned' },
    ],
  },
]

const FAQ = [
  {
    question: 'When can I buy Pro?',
    answer: 'There’s no date yet. The early-access list shows how many people want it. Joining costs nothing and doesn’t change your plan.',
  },
  {
    question: 'What happens when I reach a limit on Free?',
    answer: 'Questions come back at midnight UTC, and wikis on the 1st of the month. Files, the map, keyword search and your notes keep working.',
  },
  {
    question: `I already have more than ${FREE.repositories} repositories. Do I lose any?`,
    answer: `No. You keep them all, and you can still re-index them. You can add another once you have fewer than ${FREE.repositories}.`,
  },
  {
    question: 'Does deleting something give me my questions back?',
    answer: 'Deleting a repository frees its place and its storage. Questions and wikis you’ve already used stay counted.',
  },
  {
    question: 'Can I index private repositories?',
    answer: 'Not yet, on either plan. Gitlas reads public GitHub repositories.',
  },
]

// Table ka ek khaana: likhi hui limit, tick, "nahi hai" ka nishaan, ya "Planned" un features pe jo
// abhi bane nahi hain, taaki koi yeh na samjhe ki woh chal rahe hain.
function Cell({ value }: { value: Value }): ReactNode {
  if (value === 'planned') return <span className="text-ink-muted">Planned</span>
  if (typeof value === 'string') return value
  const Icon = value ? Check : Minus
  return (
    <>
      <Icon className={`mt-[3px] size-4 ${value ? '' : 'text-ink-faint'}`} aria-hidden="true" />
      <span className="sr-only">{value ? 'Included' : 'Not included'}</span>
    </>
  )
}

// Dono plans ek table mein: upar naam, daam aur button, neeche har limit aur feature. Phone pe row
// ka naam apni line le leta hai, taaki dono plans aamne-saamne rahein.
function Plans() {
  const { user } = useAuth()
  return (
    <table className="plans w-full text-left text-[15px]">
      <caption className="sr-only">What Free and Pro include</caption>
      <thead>
        <tr>
          <td className="max-md:hidden" />
          <th scope="col">
            <span className="text-[17px] font-medium">Free</span>
            <span className="mt-1 mb-5 block text-[2rem] leading-none font-semibold tracking-tight">₹0</span>
            <ButtonLink to={user ? '/repos' : '/sign-up'} className="w-full">
              {user ? 'Your repositories' : 'Sign up'}
            </ButtonLink>
          </th>
          <th scope="col">
            <span className="text-[17px] font-medium">Pro</span>
            <span className="ml-2 text-[13px] font-normal text-ink-muted">Not on sale yet</span>
            <span className="mt-1 mb-5 block text-[2rem] leading-none font-semibold tracking-tight">
              ₹{PRO.rupeesPerMonth}
              <span className="text-[15px] font-normal tracking-normal text-ink-muted">
                {' '}
                a month</span>
            </span>
            <EarlyAccess />
          </th>
        </tr>
      </thead>
      {GROUPS.map((group) => (
        <tbody key={group.title}>
          <tr className="plans-group">
            <th scope="colgroup" colSpan={3}>
              {group.title}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={row.name}>
              <th scope="row">{row.name}</th>
              <td>
                <Cell value={row.free} />
              </td>
              <td>
                <Cell value={row.pro} />
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}

// /pricing page: pehle tasveer ki Pro kitna aage jaata hai, phir poori table, credits ka hisaab aur
// sawaal.
export function Pricing() {
  // The browser tab names the page.
  useEffect(() => {
    const before = document.title
    document.title = 'Pricing - Gitlas'
    return () => {
      document.title = before
    }
  }, [])

  return (
    <div className="min-h-dvh">
      <PublicHeader />
      <main>
        <section className="px-5 pt-14 pb-20 sm:px-8 md:pt-20 md:pb-28">
          <div className="mx-auto grid max-w-[1240px] gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:items-center">
            <div>
              <h1 className="headline">
                Free today.
                <br />
                Pro goes deeper.
              </h1>
              <p className="mt-5 max-w-[30rem] text-[17px] leading-relaxed text-ink-muted">
                Free gives you the map, search, answers, wikis and notes. Pro will hold bigger
                repositories and let you choose the AI model. It isn’t on sale yet, so nobody is
                charged.
              </p>
            </div>
            <DepthProfile />
          </div>
        </section>

        <Section className="border-t border-line">
          <Plans />
          <p className="mt-6 text-[13.5px] text-ink-faint">
            Planned means it isn’t built yet, and neither is choosing a model. Pro’s limits may
            change before it opens.
          </p>
        </Section>

        <Section className="border-t border-line bg-raised/50">
          <div className="grid gap-x-20 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Heading title={`What ${fullNumber(PRO.creditsPerMonth)} credits cover.`}>
              Stronger models cost more to run, so they use more credits. Move the sliders to match
              a month of your work.
            </Heading>
            <CreditPlanner />
          </div>
        </Section>

        <Section>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] lg:gap-20">
            <Heading title="About the plans." />
            <Questions items={FAQ} />
          </div>
        </Section>
      </main>
    </div>
  )
}
