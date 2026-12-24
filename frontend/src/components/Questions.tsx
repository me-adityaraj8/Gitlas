/** A list of questions that open to show their answers. */
import { ChevronDown } from 'lucide-react'

export type Question = { question: string; answer: string }

// Sawaal-jawab ki list, browser ke apne <details> se, isliye keyboard pe bhi chalti hai. Front page
// aur pricing dono isi ko use karte hain.
export function Questions({ items }: { items: Question[] }) {
  return (
    <div className="border-t border-ink">
      {items.map((item) => (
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
  )
}
