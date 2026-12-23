/**
 * The app itself, open on Flask: the same Map and Architecture pages a signed-in user
 * gets. Only the graph is different, because it comes with this page instead of the API.
 */
import { ExternalLink } from 'lucide-react'

import { ArchitectureDiagram } from '../../components/ArchitectureDiagram'
import { Logo } from '../../components/Logo'
import { PathLabel } from '../../components/ui'
import { ROLES } from '../../lib/graph'
import { REPO_PAGES } from '../../lib/repoPages'
import { buttonClass } from '../../lib/styles'
import { DependencyDetails, ImpactDetails, MapWorkspace, StartDetails } from '../repo/Map'
import type { MapState } from '../repo/Map'
import { COMMIT, FLASK, flaskSource } from './flask'

export type WorkspaceState = MapState & { page: 'map' | 'architecture' }

const PAGES = REPO_PAGES.filter((page) => page.path === 'map' || page.path === 'architecture')

// Map ke right side ka panel: chuni file ka naam, GitHub ka link, aur uske rishte ya impact. Koi file
// chuni na ho toh app wali hi shuruaati jaankari.
function FilePanel({ state, onOpen }: { state: WorkspaceState; onOpen: (path: string) => void }) {
  const { path, view } = state
  return (
    <aside aria-label="Chosen file" className="min-w-0 overflow-y-auto px-4 py-5 max-md:max-h-96">
      {path === null ? (
        <StartDetails graph={FLASK} onOpen={onOpen} />
      ) : (
        <>
          <h3 className="text-sm font-normal">
            <PathLabel path={path} />
          </h3>
          <p className="mt-1 text-[12px] text-ink-faint">
            {ROLES.find((role) => role.id === FLASK.files.get(path)?.role)?.label}
          </p>
          <a
            href={flaskSource(path)}
            target="_blank"
            rel="noreferrer noopener"
            className={buttonClass('secondary', 'mt-4 mb-5 h-8 px-2.5 text-[13px]')}
          >
            Read it on GitHub
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
          {view === 'dependencies' ? (
            <DependencyDetails graph={FLASK} path={path} onOpen={onOpen} />
          ) : (
            <ImpactDetails graph={FLASK} path={path} onOpen={onOpen} />
          )}
        </>
      )}
    </aside>
  )
}

// Poori window: upar repo ka naam aur do pages, neeche chuna hua page. Kya khula hai yeh Landing ke
// paas rehta hai, taaki pehli screen ke map pe click karke bhi yahan file khul sake.
export function Workspace({
  state,
  onChange,
}: {
  state: WorkspaceState
  onChange: (changes: Partial<WorkspaceState>) => void
}) {
  return (
    <div
      id="workspace"
      className="scroll-mt-20 overflow-hidden rounded-xl border border-line-strong bg-canvas shadow-[0_40px_90px_-50px_rgb(0_0_0/0.65)]"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line bg-panel px-4 py-1.5">
        <p className="flex h-9 items-center gap-2.5 text-[14px]">
          <Logo className="size-[18px]" />
          <span>
            <span className="text-ink-muted">pallets / </span>
            <span className="font-semibold">flask</span>
          </span>
        </p>
        <div className="flex gap-1" role="radiogroup" aria-label="Page">
          {PAGES.map((page) => (
            <button
              key={page.path}
              type="button"
              role="radio"
              aria-checked={state.page === page.path}
              onClick={() => onChange({ page: page.path as WorkspaceState['page'] })}
              className={`inline-flex h-9 items-center gap-2 rounded-md px-3 text-[14px] font-medium transition-colors ${
                state.page === page.path ? 'bg-raised text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <page.icon className="size-4" aria-hidden="true" />
              {page.label}
            </button>
          ))}
        </div>
        <p className="ml-auto text-[13px] text-ink-faint max-md:hidden">
          main at <span className="font-mono">{COMMIT}</span>
        </p>
      </div>
      {state.page === 'map' ? (
        <MapWorkspace
          graph={FLASK}
          state={state}
          onChange={onChange}
          wheelPans={false}
          className="md:h-[44rem]"
          panel={<FilePanel state={state} onOpen={(path) => onChange({ path })} />}
        />
      ) : (
        <div className="overflow-y-auto p-5 sm:p-7 md:h-[44rem]">
          <ArchitectureDiagram
            graph={FLASK}
            onOpenFile={(path) => onChange({ page: 'map', path, view: 'dependencies' })}
          />
        </div>
      )}
    </div>
  )
}
