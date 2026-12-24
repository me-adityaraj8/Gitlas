/**
 * The end of the page: one invitation, drawn as islands on a sea chart. Whatever you type
 * or point at becomes the land; coast.ts draws it. In the corner, where maps are signed,
 * is who made Gitlas.
 */
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

import { Button } from '../../components/ui'
import { useTheme } from '../../lib/theme'
import { useSeen } from '../../lib/useSeen'
import { LETTERS, createCoast, linesOf } from './coast'
import { useStart } from './useStart'

const TITLE = ['Map any', 'repository']
const SMALL_ONES = ['psf/requests', 'chalk/chalk', 'axios/axios']

const MAKER = {
  name: 'Aditya',
  about: 'Computer science engineering student',
  portfolio: 'https://me-adityaraj8.vercel.app',
  github: 'github.com/me-adityaraj8',
}

// `lines` ko canvas pe zameen bana ke dikhata hai, theek wahan jahan `label` hai. Section screen pe
// aaye tab shuru hota hai, aur shabd, theme ya screen ka size badalne pe dobara banta hai. Batata
// hai ki chart ban sakta hai ya nahi; na ban sake toh page seedha text dikhata hai.
function useCoast(
  canvas: RefObject<HTMLCanvasElement | null>,
  label: RefObject<HTMLElement | null>,
  lines: string[],
): boolean {
  const coast = useRef<ReturnType<typeof createCoast>>(null)
  const [ready, setReady] = useState(false)
  const [size, setSize] = useState('')
  const seen = useSeen(canvas)
  const theme = useTheme()
  const words = lines.join('\n')

  // Canvas ko taiyaar karta hai aur font ka intezaar karta hai, warna akshar galat font mein bante.
  useEffect(() => {
    const sea = canvas.current!
    coast.current = createCoast(sea)
    if (!coast.current) return
    document.fonts.load(LETTERS).then(() => setReady(true))
    const lost = () => setReady(false)
    sea.addEventListener('webglcontextlost', lost)
    const resize = new ResizeObserver(() => setSize(`${sea.clientWidth} ${sea.clientHeight}`))
    resize.observe(sea)
    return () => {
      sea.removeEventListener('webglcontextlost', lost)
      resize.disconnect()
      coast.current?.stop()
    }
  }, [canvas])

  useEffect(() => {
    if (!ready || !seen || !size) return
    const sea = canvas.current!.getBoundingClientRect()
    const box = label.current!.getBoundingClientRect()
    coast.current!.show(
      words.split('\n'),
      { x: box.x - sea.x, y: box.y - sea.y, width: box.width, height: box.height },
      theme,
    )
  }, [canvas, label, ready, seen, size, theme, words])

  return ready
}

// Banane wale ka naam, jaise purane naksho ke kone mein naksha banane wale ka hota tha. Naam pe
// click karne se portfolio khulta hai, neeche wale link se GitHub.
function Maker() {
  return (
    <div className="border border-ink p-1 max-sm:w-full">
      <div className="border border-ink bg-canvas px-4 py-5 text-center text-[14px] text-balance text-ink-muted sm:px-8">
        <p>Designed and built by</p>
        <a
          href={MAKER.portfolio}
          target="_blank"
          rel="noreferrer noopener"
          title="Open portfolio"
          className="display mt-1.5 inline-block text-[2.1rem] text-ink underline decoration-line-strong decoration-2 underline-offset-[6px] hover:decoration-ink"
        >
          {MAKER.name}
        </a>
        <p className="mt-2.5">{MAKER.about}</p>
        <a
          href={`https://${MAKER.github}`}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-2 inline-flex items-center gap-1 font-mono text-[13px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
        >
          {MAKER.github}
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  )
}

// Poora aakhri hissa. Bade akshar hi box ka label hain, isliye unpe click karne se bhi likhna shuru
// hota hai. Neeche ke naamon pe pointer laane se zameen badalti hai, click se naam box mein aata hai.
export function Destination() {
  const { value, setValue, submit } = useStart()
  const [pointed, setPointed] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const label = useRef<HTMLLabelElement>(null)
  const drawn = useCoast(canvas, label, linesOf(pointed ?? value, TITLE))

  return (
    <section className="relative isolate overflow-hidden px-5 pt-20 pb-16 sm:px-8 md:pt-24 md:pb-20">
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 -z-10 size-full" />
      <div className="mx-auto max-w-[1240px]">
        <h2>
          <label
            ref={label}
            htmlFor="destination"
            className={`display grid h-[clamp(11rem,30vw,27rem)] cursor-text place-items-center text-[min(15vw,14rem)] leading-[0.84] whitespace-nowrap select-none ${drawn ? 'text-transparent' : ''}`}
          >
            <span className="text-center">
              {TITLE[0]} <br />
              {TITLE[1]}
            </span>
          </label>
        </h2>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-x-16 gap-y-14 md:mt-14">
          <form onSubmit={submit} className="w-full max-w-[38rem] lg:w-auto lg:flex-1">
            <div className="flex items-end gap-5">
              <input
                id="destination"
                value={value}
                onChange={(event) => {
                  setValue(event.target.value)
                  setPointed(null) // the pointer may still rest on a name below
                }}
                placeholder="owner/name or a link"
                autoComplete="off"
                spellCheck={false}
                className="h-13 min-w-0 flex-1 border-b-2 border-ink bg-transparent text-[20px] placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
              <Button type="submit" variant="primary" className="h-13 px-6 text-[16px]">
                Map it
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <p className="mt-4 text-[14.5px] text-ink-muted">
              Or start with an example:{' '}
              {SMALL_ONES.map((name, index) => (
                <span key={name}>
                  {index > 0 && ', '}
                  <button
                    type="button"
                    onClick={() => setValue(name)}
                    onPointerEnter={() => setPointed(name)}
                    onPointerLeave={() => setPointed(null)}
                    className="rounded font-mono text-[13.5px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
                  >
                    {name}
                  </button>
                </span>
              ))}
            </p>
          </form>
          <Maker />
        </div>
      </div>
    </section>
  )
}
