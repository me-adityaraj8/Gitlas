/** Three sliders that show what a month of Pro credits covers. */
import { useState } from 'react'

import { ScaleBar } from '../../components/ScaleBar'
import { CREDIT_COSTS, PRO, fullNumber } from '../../lib/plans'

type Kind = keyof typeof CREDIT_COSTS

const SLIDERS: { kind: Kind; name: string; max: number; step: number }[] = [
  { kind: 'fast', name: 'Questions to a fast model', max: 1_000, step: 10 },
  { kind: 'strong', name: 'Questions to a strong model', max: 100, step: 1 },
  { kind: 'wiki', name: 'Wikis', max: 100, step: 1 },
]

// User andaza lagata hai ki mahine mein kya kya karega, aur turant dikhta hai ki 1,000 credits mein
// woh aata hai ya nahi. Kuch save nahi hota.
export function CreditPlanner() {
  const [amounts, setAmounts] = useState<Record<Kind, number>>({ fast: 300, strong: 40, wiki: 10 })
  const total = SLIDERS.reduce(
    (sum, { kind }) => sum + amounts[kind] * CREDIT_COSTS[kind].credits,
    0,
  )
  const left = PRO.creditsPerMonth - total

  return (
    <div>
      {SLIDERS.map(({ kind, name, max, step }) => {
        const { credits, models } = CREDIT_COSTS[kind]
        return (
          <div key={kind} className="border-b border-line py-5 first:pt-0">
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor={`credits-${kind}`} className="text-[17px] font-medium">
                {name}
              </label>
              <span className="text-[17px] font-semibold">{fullNumber(amounts[kind])}</span>
            </div>
            <p className="mt-0.5 text-[14px] text-ink-muted">
              {models}. {credits === 1 ? '1 credit' : `${credits} credits`} each.
            </p>
            <input
              id={`credits-${kind}`}
              type="range"
              min={0}
              max={max}
              step={step}
              value={amounts[kind]}
              onChange={(event) => setAmounts({ ...amounts, [kind]: Number(event.target.value) })}
              className="mt-3 h-6 w-full cursor-pointer accent-ink"
            />
          </div>
        )
      })}
      <div className="pt-6">
        <p className="mb-3 text-[17px]" aria-live="polite">
          <span className="font-semibold">{fullNumber(total)} credits.</span>{' '}
          <span className="text-ink-muted">
            {left >= 0
              ? `${fullNumber(left)} left of the month’s ${fullNumber(PRO.creditsPerMonth)}.`
              : `${fullNumber(-left)} more than a month holds.`}
          </span>
        </p>
        <ScaleBar used={total} max={PRO.creditsPerMonth} label="Credits planned" />
      </div>
    </div>
  )
}
