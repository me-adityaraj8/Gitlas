/** What every section of the front page shares: its width, its spacing and its heading. */
import type { ReactNode } from 'react'

// Page ka ek hissa: 1240px tak ka content, dono taraf barabar jagah. Upar ki bar bhi isi naap pe hai,
// isliye logo aur headlines ek hi seedh mein rehte hain.
export function Section({
  id,
  className = '',
  children,
}: {
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`px-5 py-20 sm:px-8 md:py-28 ${className}`}>
      <div className="mx-auto max-w-[1240px]">{children}</div>
    </section>
  )
}

// Section ki headline aur uske neeche ek chhota paragraph.
export function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h2 className="headline max-w-[38rem]">{title}</h2>
      {children && (
        <p className="mt-4 max-w-[36rem] text-[17px] leading-relaxed text-ink-muted">{children}</p>
      )}
    </div>
  )
}
