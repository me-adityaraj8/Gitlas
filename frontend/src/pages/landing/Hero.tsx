/** The first screen: what Gitlas does, a box to try it, and Flask drawn as a map. */
import { useState } from 'react'

import { COMMIT, FLASK, IMPORTS, PLACES, SUMMIT, placeOf } from './flask'
import { StartForm } from './StartForm'
import { TerrainMap } from './TerrainMap'

// "1 file", "44 files".
function files(count: number): string {
  return `${count} ${count === 1 ? 'file' : 'files'}`
}

// Map ke neeche ki patti, jaise chart ke kinaare pe key hoti hai: chuni file ka naam, dono rangon ki
// lines ka matlab ginti ke saath, aur map ko kaise padhna hai.
function MapKey({ path }: { path: string }) {
  const importers = FLASK.importedBy.get(path)?.length ?? 0
  const imports = placeOf(path).imports.length
  return (
    <div className="relative bg-sea">
      <div className="chart-edge" aria-hidden="true" />
      <div className="px-5 sm:px-8">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-10 gap-y-2 py-4 text-[13.5px]">
          <p className="min-w-[14rem] font-mono text-[13px] font-medium text-ink max-sm:w-full">{path}</p>
          <p className="inline-flex min-w-[10.5rem] items-center gap-2.5 text-ink-muted">
            <span className="h-0.5 w-6 rounded-full bg-water" aria-hidden="true" />
            imported by {files(importers)}
          </p>
          <p className="inline-flex min-w-[6.5rem] items-center gap-2.5 text-ink-muted">
            <span className="h-0.5 w-6 rounded-full bg-accent" aria-hidden="true" />
            imports {imports}
          </p>
          <p className="ml-auto text-ink-faint max-xl:ml-0 max-xl:w-full">
            Flask at {COMMIT}, drawn from its {IMPORTS} imports. The more files import a file, the
            higher it stands.
          </p>
        </div>
      </div>
    </div>
  )
}

// Pehli screen. Shuru mein sabse oonchi file chuni hoti hai, isliye saare islands se lines ek hi
// jagah aati dikhti hain; map pe pointer le jao toh us file ke raaste dikhte hain. Badi screen pe
// map text ke peeche hai aur height width se bandhi hai (62.5vw), warna map text ke neeche aa jaata.
// Phone aur tablet pe map text ke neeche alag se aata hai.
export function Hero({ onOpen }: { onOpen: (path: string) => void }) {
  const [pointed, setPointed] = useState<string | null>(null)
  const active = pointed ?? SUMMIT
  return (
    <section className="relative isolate flex flex-col bg-sea lg:min-h-[min(100svh,64rem,62.5vw)]">
      <div className="pointer-events-none relative z-10 flex flex-1 items-center px-5 pt-24 pb-8 sm:px-8 lg:pb-14">
        <div className="mx-auto w-full max-w-[1240px]">
          <div className="pointer-events-auto w-full max-w-[34rem] lg:max-xl:max-w-[26rem]">
            <h1 className="display">Know your way around any codebase.</h1>
            <p className="mt-6 max-w-[29rem] text-[18px] leading-relaxed text-ink-muted md:text-[19px]">
              Gitlas turns a public GitHub repository into a map of how its files connect, and
              answers questions with the exact lines behind them.
            </p>
            <div className="mt-8">
              <StartForm />
            </div>
          </div>
        </div>
      </div>
      <TerrainMap
        active={active}
        onPoint={setPointed}
        onOpen={onOpen}
        label={`A map of Flask's ${PLACES.length} Python files. Most of them import src/flask/__init__.py, its highest point.`}
        className="relative h-[24rem] md:aspect-video md:h-auto lg:absolute lg:inset-x-0 lg:top-0 lg:bottom-14 lg:aspect-auto"
      />
      <MapKey path={active} />
    </section>
  )
}
