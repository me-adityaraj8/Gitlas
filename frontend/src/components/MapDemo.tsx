/** The landing page's two working examples: a small map, and a change traced through it. */
import { FileCode2, GitBranch, Waypoints } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ROLES, buildGraph, dependenciesOf, impactOf } from '../lib/graph'
import { planDependencies, planImpact } from '../lib/mapLayout'
import { MapCanvas } from './MapCanvas'
import { TerrainArt } from './TerrainArt'

// A made-up project, a library's lending desk, used only for these examples.
const EXAMPLE = buildGraph([
  { path: 'app/main.py', role: 'library', imports: ['app/routes/loans.py', 'app/routes/books.py'] },
  { path: 'app/routes/loans.py', role: 'routes', imports: ['app/auth.py', 'app/catalog.py'] },
  { path: 'app/routes/books.py', role: 'routes', imports: ['app/catalog.py'] },
  { path: 'app/auth.py', role: 'library', imports: ['app/config.py'] },
  { path: 'app/catalog.py', role: 'library', imports: ['app/config.py'] },
  { path: 'app/config.py', role: 'config', imports: [] },
  { path: 'tests/test_loans.py', role: 'tests', imports: ['app/routes/loans.py'] },
])

const TABS = [
  { id: 'dependencies', label: 'Dependencies', icon: Waypoints },
  { id: 'impact', label: 'Impact', icon: GitBranch },
] as const

// Landing page ka chalta hua map: asli Map page wala hi canvas aur wahi hisaab, bas example project
// pe. Sign up se pehle hi file pe click karke dekh sakte ho; koi API call nahi hoti.
export function MapDemo() {
  const [selected, setSelected] = useState('app/catalog.py')
  const [view, setView] = useState<'dependencies' | 'impact'>('dependencies')
  const plan = useMemo(
    () => (view === 'impact' ? planImpact(EXAMPLE, selected) : planDependencies(EXAMPLE, selected)),
    [view, selected],
  )
  const importers = EXAMPLE.importedBy.get(selected) ?? []
  const imports = dependenciesOf(EXAMPLE, selected).filter((item) => item.depth === 1)
  const name = selected.split('/').pop()

  return (
    <div className="relative overflow-hidden rounded-[24px] border border-hairline-strong bg-slate p-2 sm:rounded-[34px] sm:p-10">
      <TerrainArt seed={12} />
      <div className="relative rounded-2xl border border-hairline-strong bg-graphite p-3 sm:p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-[16px]">A map to try</h3>
            <p className="text-[12px] text-mist-muted">Click any file to move to it.</p>
          </div>
          <div role="radiogroup" aria-label="Read the example map" className="flex gap-1">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="radio"
                aria-checked={view === tab.id}
                onClick={() => setView(tab.id)}
                className={`flex items-center gap-2 border-b-2 px-3 py-2 text-[13px] font-medium transition-colors ${
                  view === tab.id
                    ? 'border-mist text-mist'
                    : 'border-transparent text-mist-muted hover:text-mist'
                }`}
              >
                <tab.icon className="size-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-hairline-strong">
          <p className="border-b border-hairline px-4 py-2.5 font-mono text-[12px] text-mist-muted">
            example/lending-desk
          </p>
          <div className="grid lg:grid-cols-[10.5rem_minmax(0,1fr)_9.5rem]">
            <div className="hidden border-r border-hairline p-3 font-mono text-[11.5px] lg:block">
              <p className="mb-3 font-semibold">Explorer</p>
              <ul className="space-y-2 text-mist-muted">
                {ROLES.map((role) => {
                  const count = [...EXAMPLE.files.values()].filter((file) => file.role === role.id).length
                  return count === 0 ? null : (
                    <li key={role.id} className="flex justify-between gap-2">
                      <span className="truncate">{role.label}</span>
                      {count}
                    </li>
                  )
                })}
              </ul>
            </div>
            <MapCanvas
              plan={plan}
              graph={EXAMPLE}
              selected={selected}
              onOpen={setSelected}
              className="h-[26rem]"
            />
            <div className="border-t border-hairline p-3 font-mono text-[11.5px] lg:border-t-0 lg:border-l">
              <p className="mb-3 font-semibold">Structure</p>
              <p className="mb-2 font-semibold break-all text-highlight">{name}</p>
              <p className="text-mist-muted">Imported by {importers.length}</p>
              <p className="mt-1 text-mist-muted">Imports {imports.length}</p>
            </div>
          </div>
        </div>
        <p className="pt-4 text-center text-[12px] text-mist-muted" aria-live="polite">
          {view === 'impact'
            ? `A change to ${name} could reach ${impactOf(EXAMPLE, selected).length} files.`
            : `Files on the left import ${name}. It imports the files on the right.`}
        </p>
      </div>
    </div>
  )
}

const CHOICES = ['app/catalog.py', 'app/auth.py', 'app/config.py']

// "Yeh file badli toh kya hoga?" ka chhota example: ek file chuno aur dekho kaunsi files tak asar
// pahunch sakta hai. Ginti impactOf se aati hai, haath se likhi hui nahi.
export function ImpactDemo() {
  const [selected, setSelected] = useState(CHOICES[0])
  const reached = impactOf(EXAMPLE, selected)
  const direct = reached.filter((item) => item.depth === 1).length

  return (
    <div className="rounded-3xl border border-highlight/30 bg-[#221708] p-3 sm:p-5">
      <div className="rounded-2xl border border-highlight/25 bg-graphite p-5">
        <div className="flex items-center justify-between gap-3 border-b border-hairline pb-4">
          <h3 className="flex items-center gap-2 text-[15px]">
            <GitBranch className="size-4 text-highlight" aria-hidden="true" />
            Impact
          </h3>
          <span className="font-mono text-[11px] text-mist-faint">example/lending-desk</span>
        </div>
        <p className="mt-4 text-[14px] font-semibold">Suppose you edit</p>
        <div className="mt-2.5 flex flex-wrap gap-2" role="radiogroup" aria-label="File to change">
          {CHOICES.map((path) => (
            <button
              key={path}
              type="button"
              role="radio"
              aria-checked={path === selected}
              onClick={() => setSelected(path)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[13px] transition-colors ${
                path === selected
                  ? 'border-highlight-soft bg-highlight text-highlight-ink'
                  : 'border-hairline-strong bg-slate-raised text-mist hover:border-highlight/50'
              }`}
            >
              <FileCode2 className="size-3.5" aria-hidden="true" />
              {path.split('/').pop()}
            </button>
          ))}
        </div>
        <div className="mt-5 flex items-center gap-3" aria-live="polite">
          <span className="text-[34px] leading-none font-bold tabular-nums">{reached.length}</span>
          <div>
            <p className="text-[14px] font-semibold">files to check</p>
            <p className="text-[12px] text-mist-muted">
              {direct} direct, {reached.length - direct} indirect
            </p>
          </div>
        </div>
        <ul className="mt-3 min-h-52 divide-y divide-hairline border-t border-hairline font-mono text-[12px]">
          {reached.map((item) => (
            <li key={item.path} className="flex justify-between gap-3 py-2">
              <span className="truncate">{item.path}</span>
              <span className={item.depth === 1 ? 'text-highlight' : 'text-mist-faint'}>
                {item.depth === 1 ? 'direct' : `${item.depth} steps`}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
