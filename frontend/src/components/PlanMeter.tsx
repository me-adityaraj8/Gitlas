/** What the signed-in user has used of their plan, on the dashboard. */
import { Link } from 'react-router'

import { fullNumber, resetTime, toMegabytes } from '../lib/plans'
import type { Usage } from '../lib/types'
import { ScaleBar } from './ScaleBar'

type Gauge = { name: string; used: number; max: number; unit?: string; note?: string }

// Plan ke hisaab se kaunse meter dikhane hain: Free mein sawaal aur wikis, Pro mein credits. Repos
// aur code dono mein. Purane users ke paas limit se zyada repos ho sakte hain, unhe batata hai ki
// woh repos kahin nahi ja rahe.
function gaugesOf(usage: Usage): Gauge[] {
  const ai: Gauge[] = []
  if (usage.credits_per_month !== null) {
    ai.push({
      name: 'Credits this month',
      used: usage.credits_used,
      max: usage.credits_per_month,
      note: `Renews ${resetTime('month')}`,
    })
  }
  if (usage.questions_per_day !== null) {
    ai.push({
      name: 'Questions today',
      used: usage.questions_today,
      max: usage.questions_per_day,
      note: `Resets at ${resetTime('day')}`,
    })
  }
  if (usage.wikis_per_month !== null) {
    ai.push({
      name: 'Wikis this month',
      used: usage.wikis_this_month,
      max: usage.wikis_per_month,
      note: `Resets ${resetTime('month')}`,
    })
  }
  return [
    ...ai,
    {
      name: 'Repositories',
      used: usage.repositories,
      max: usage.repositories_max,
      note:
        usage.repositories > usage.repositories_max
          ? 'You keep all of them'
          : usage.repositories === usage.repositories_max
            ? 'Delete one to add another'
            : undefined,
    },
    {
      name: 'Code stored',
      used: toMegabytes(usage.bytes_stored),
      max: toMegabytes(usage.bytes_stored_max),
      unit: 'MB',
    },
  ]
}

// Dashboard ke upar ki patti: plan ka naam, har limit ka meter, aur plans page ka link.
export function PlanMeter({ usage }: { usage: Usage }) {
  return (
    <section aria-label="Your plan" className="border-y border-line py-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[15px]">{usage.plan === 'pro' ? 'Pro' : 'Free'} plan</h2>
        <Link
          to="/pricing"
          className="text-[13px] text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
        >
          See plans
        </Link>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-5 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
        {gaugesOf(usage).map(({ name, used, max, unit = '', note }) => (
          <div key={name}>
            <dt className="text-[13px] text-ink-muted">{name}</dt>
            <dd>
              <p className="mt-0.5 mb-2 text-[15px]">
                <span className="font-semibold">{fullNumber(used)}</span>
                <span className="text-ink-muted">
                  {' '}
                  of {fullNumber(max)} {unit}
                </span>
              </p>
              <ScaleBar used={used} max={max} label={name} />
              {note && <p className="mt-1.5 text-[12.5px] text-ink-faint">{note}</p>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
