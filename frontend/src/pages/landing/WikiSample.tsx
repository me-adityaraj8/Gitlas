/** A piece of the wiki Gitlas wrote about Flask: its pages, and part of page 2.2. */
import { Logo } from '../../components/Logo'
import { Markdown } from '../../components/Markdown'
import type { Citation } from '../../lib/types'
import { SourceChip } from './Insets'

const PAGES = [
  ['1', 'Project Overview'],
  ['2', 'Core Application'],
  ['2.1', 'Application Factory & Lifecycle'],
  ['2.2', 'Routing & Blueprints'],
  ['3', 'Command Line Interface'],
  ['4', 'Configuration & Settings'],
  ['5', 'Templating & JSON'],
  ['6', 'Testing & Quality'],
  ['7', 'Extension Development'],
]
const OPEN = '2.2'

const TEXT =
  'Applications attach blueprints using `App.register_blueprint(self, blueprint, **options)` in ' +
  '`src/flask/sansio/app.py`, which is also decorated with `@setupmethod` [S1]. It records the ' +
  "blueprint in the application's `blueprints` attribute and delegates to " +
  '`blueprint.register(self, options)` [S1].'

const SOURCES: Citation[] = [
  { id: 'S1', path: 'src/flask/sansio/app.py', start_line: 570, end_line: 596, symbol: 'App.register_blueprint' },
]

const ACTORS = [
  { name: 'App.register_blueprint', x: 96, width: 184 },
  { name: 'Blueprint', x: 298, width: 104 },
  { name: 'BlueprintSetupState', x: 508, width: 168 },
]
const CALLS = [
  { from: 96, to: 298, label: 'register(self, options)' },
  { from: 298, to: 508, label: 'make_setup_state(...)' },
  { from: 298, to: 508, label: 'run deferred_functions(state)' },
]

// Wiki page ka wahi sequence diagram, SVG mein. Asli wiki mein Mermaid ise banata hai, par sirf ek
// diagram ke liye front page pe itni badi library load karna theek nahi.
function RegistrationDiagram() {
  return (
    <svg
      viewBox="0 0 600 196"
      role="img"
      aria-label="App.register_blueprint calls register on the Blueprint, which makes a BlueprintSetupState and runs its deferred functions with it"
      className="mt-6 w-full font-mono text-[12px]"
    >
      {ACTORS.map((actor) => (
        <g key={actor.name}>
          <path d={`M${actor.x} 36V196`} className="stroke-line-strong" strokeDasharray="4 4" />
          <rect
            x={actor.x - actor.width / 2}
            y="1"
            width={actor.width}
            height="34"
            rx="5"
            className="fill-raised stroke-line-strong"
          />
          <text x={actor.x} y="22" textAnchor="middle" className="fill-ink">
            {actor.name}
          </text>
        </g>
      ))}
      {CALLS.map((call, index) => {
        const y = 80 + index * 48
        return (
          <g key={call.label}>
            <path d={`M${call.from} ${y}H${call.to - 9}`} className="stroke-ink-muted" strokeWidth="1.5" />
            <path d={`M${call.to - 10} ${y - 4.5}L${call.to} ${y}L${call.to - 10} ${y + 4.5}Z`} className="fill-ink-muted" />
            <text x={(call.from + call.to) / 2} y={y - 9} textAnchor="middle" className="fill-ink-muted text-[11.5px]">
              {call.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

// Wiki ka namoona: left mein pages ki list, right mein page ka ek hissa diagram ke saath. Live site pe
// abhi koi wiki na bhi ho toh bhi padhne wala dekh leta hai ki wiki kaisi hoti hai.
export function WikiSample() {
  return (
    <figure className="overflow-hidden rounded-xl border border-line-strong bg-canvas">
      <figcaption className="flex items-center gap-2.5 border-b border-line bg-panel px-5 py-3 text-[14px]">
        <Logo className="size-[18px]" />
        <span>
          <span className="text-ink-muted">pallets / </span>
          <span className="font-semibold">flask</span>
        </span>
        <span className="ml-auto text-[13px] text-ink-faint">Wiki, {PAGES.length} pages</span>
      </figcaption>
      <div className="grid sm:grid-cols-[13.5rem_minmax(0,1fr)]">
        <ol className="border-line p-4 max-sm:border-b sm:border-r">
          {PAGES.map(([number, title]) => (
            <li
              key={number}
              aria-current={number === OPEN ? 'page' : undefined}
              className={`flex gap-2 rounded-md py-1.5 pr-2 text-[13.5px] leading-snug ${
                number.includes('.') ? 'pl-5' : 'pl-2'
              } ${number === OPEN ? 'bg-raised font-medium text-ink' : 'text-ink-muted max-sm:hidden'}`}
            >
              <span className="w-7 shrink-0 font-mono text-[12px] leading-[1.6] text-ink-faint">{number}</span>
              {title}
            </li>
          ))}
        </ol>
        <div className="min-w-0 p-6 sm:p-8">
          <h3 className="text-[24px]">Routing &amp; Blueprints</h3>
          <h4 className="mt-5 border-b border-line pb-2 text-[17px] font-semibold tracking-tight">
            Blueprint Registration Flow
          </h4>
          <div className="mt-4 text-[15px]">
            <Markdown citations={SOURCES} renderCitation={(citation) => <SourceChip citation={citation} />}>
              {TEXT}
            </Markdown>
          </div>
          <RegistrationDiagram />
        </div>
      </div>
    </figure>
  )
}
