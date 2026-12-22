/** The landing page's two working examples: a small map, and a change traced through it. */
import { GitBranch, Waypoints } from 'lucide-react'
import { useMemo, useState } from 'react'

import { buildGraph, dependenciesOf, impactOf } from '../lib/graph'
import { planDependencies, planImpact } from '../lib/mapLayout'
import { MapCanvas } from './MapCanvas'

// A made-up project, a library's lending desk, used only for these examples.
const EXAMPLE = buildGraph([
  { path: 'app/main.py', role: 'library', imports: ['app/routes/loans.py', 'app/routes/books.py'] },
  { path: 'app/routes/loans.py', role: 'routes', imports: ['app/auth.py', 'app/catalog.py'] },
  { path: 'app/routes/books.py', role: 'routes', imports: ['app/catalog.py'] },
  { path: 'app/auth.py', role: 'library', imports: ['app/config.py'] },
  { path: 'app/catalog.py', role: 'library', imports: ['app/config.py', 'db/models.py'] },
  { path: 'app/config.py', role: 'config', imports: [] },
  { path: 'db/models.py', role: 'library', imports: ['db/session.py'] },
  { path: 'db/session.py', role: 'library', imports: ['app/config.py'] },
  { path: 'tests/test_loans.py', role: 'tests', imports: ['app/routes/loans.py'] },
  { path: 'tests/test_catalog.py', role: 'tests', imports: ['app/catalog.py'] },
])

const VIEWS = [
  { id: 'dependencies', label: 'Dependencies', icon: Waypoints },
  { id: 'impact', label: 'Impact', icon: GitBranch },
] as const

// Example map ke side panel ki ek list ("Imported by 3"), jiski har file pe click karke wahan ja
// sakte ho.
function NeighbourList({
  label,
  paths,
  onOpen,
}: {
  label: string
  paths: string[]
  onOpen: (path: string) => void
}) {
  return (
    <div className="mt-5">
      <h4 className="text-[13px] text-ink-muted">
        {label} {paths.length}
      </h4>
      <ul className="mt-1.5 font-mono text-[12px]">
        {paths.map((path) => (
          <li key={path}>
            <button
              type="button"
              onClick={() => onOpen(path)}
              className="w-full truncate rounded-md py-1 text-left text-ink transition-colors hover:text-accent"
            >
              {path}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Landing page ka chalta hua map: asli Map page wala hi canvas aur wahi hisaab, bas example project
// pe. Sign up se pehle hi file pe click karke ya card khiska ke dekh sakte ho; koi API call nahi.
export function MapDemo() {
  const [selected, setSelected] = useState('app/catalog.py')
  const [view, setView] = useState<'dependencies' | 'impact'>('dependencies')
  const plan = useMemo(
    () => (view === 'impact' ? planImpact(EXAMPLE, selected) : planDependencies(EXAMPLE, selected)),
    [view, selected],
  )
  const importers = EXAMPLE.importedBy.get(selected) ?? []
  const imports = dependenciesOf(EXAMPLE, selected)
    .filter((item) => item.depth === 1)
    .map((item) => item.path)
  const name = selected.split('/').pop()

  return (
    <div className="neatline">
      <div className="border border-frame bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-3 py-2 sm:px-4">
          <p className="font-mono text-[12px]">
            example/lending-desk <span className="text-ink-faint max-sm:hidden">(made up)</span>
          </p>
          <div role="radiogroup" aria-label="Read the example map" className="flex gap-1">
            {VIEWS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={view === option.id}
                onClick={() => setView(option.id)}
                className={`inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] font-medium transition-colors ${
                  view === option.id ? 'bg-raised text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <option.icon className="size-3.5" aria-hidden="true" />
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_17rem]">
          <MapCanvas
            key={`${selected}|${view}`}
            plan={plan}
            graph={EXAMPLE}
            selected={selected}
            onOpen={setSelected}
            view={view}
            className="h-[25rem] lg:h-[31rem]"
          />
          <div className="border-t border-line p-5 text-left lg:border-t-0 lg:border-l">
            <h3 className="font-mono text-[14px] break-all text-accent">{name}</h3>
            <p className="mt-2 text-[13px] text-ink-muted lg:min-h-10" aria-live="polite">
              {view === 'impact'
                ? `A change to ${name} could reach ${impactOf(EXAMPLE, selected).length} files.`
                : `Files on the left import ${name}. It imports the files on the right.`}
            </p>
            <div className="grid-cols-2 gap-6 max-lg:grid">
              <NeighbourList label="Imported by" paths={importers} onOpen={setSelected} />
              <NeighbourList label="Imports" paths={imports} onOpen={setSelected} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const CHOICES = ['app/catalog.py', 'app/auth.py', 'db/models.py']

// "Yeh file badli toh kya hoga?" ka chhota example: ek file chuno aur dekho kaunsi files tak asar
// pahunch sakta hai. Ginti impactOf se aati hai, haath se likhi hui nahi.
export function ImpactDemo() {
  const [selected, setSelected] = useState(CHOICES[0])
  const reached = impactOf(EXAMPLE, selected)
  const direct = reached.filter((item) => item.depth === 1).length

  return (
    <div className="overflow-hidden rounded-xl border border-line-strong bg-panel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-3">
        <p className="text-[14px] text-ink-muted">If you edit</p>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="File to change">
          {CHOICES.map((path) => (
            <button
              key={path}
              type="button"
              role="radio"
              aria-checked={path === selected}
              onClick={() => setSelected(path)}
              className={`h-8 rounded-md px-2.5 font-mono text-[12.5px] transition-colors ${
                path === selected ? 'bg-accent text-accent-ink' : 'text-ink-muted hover:bg-raised hover:text-ink'
              }`}
            >
              {path.split('/').pop()}
            </button>
          ))}
        </div>
      </div>
      <p className="px-5 pt-5 text-[17px] font-medium" aria-live="polite">
        {reached.length} files to check:{' '}
        <span className="font-normal text-ink-muted">
          {direct} direct, {reached.length - direct} indirect
        </span>
      </p>
      <ul className="min-h-[15.5rem] px-5 pt-3 pb-4 font-mono text-[13px]">
        {reached.map((item) => (
          <li key={item.path} className="flex h-9 items-center gap-3">
            {/* One mark per step away from the edited file. */}
            <span className="flex w-9 shrink-0 gap-1" aria-hidden="true">
              {Array.from({ length: item.depth }, (_, step) => (
                <span
                  key={step}
                  className={`size-1.5 rounded-full ${item.depth === 1 ? 'bg-accent' : 'bg-ink-faint'}`}
                />
              ))}
            </span>
            <span className="truncate">{item.path}</span>
            <span className="ml-auto shrink-0 text-[12px] text-ink-faint">
              {item.depth === 1 ? 'imports it' : `${item.depth} steps away`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
