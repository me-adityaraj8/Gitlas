/**
 * Free and Pro as the depth profile of a sea: at each limit a line is dropped to the bottom
 * of the Free shelf and on to where Pro reaches. Depths are to scale: Free is 1 everywhere,
 * Pro is as many times deeper as its limit is higher.
 */
import { FREE, PRO, fullNumber } from '../../lib/plans'

const STATIONS = [
  { name: 'Repositories', free: FREE.repositories, pro: PRO.repositories, unit: '' },
  { name: 'Files in each', free: FREE.filesPerRepository, pro: PRO.filesPerRepository, unit: '' },
  { name: 'Code in each', free: FREE.mbPerRepository, pro: PRO.mbPerRepository, unit: ' MB' },
  { name: 'Code in total', free: FREE.mbStored, pro: PRO.mbStored, unit: ' MB' },
]

// The drawing is 100 wide and stretches to its box; heights are in pixels.
const HEIGHT = 400
const SURFACE = 24
const FATHOM = 62 // the depth of 1x
const LINE = 0.14 // where a station's line hangs, as a share of its column

// Kitni gehraai pe line rukti hai: Free ki limit ek "fathom" hai, Pro uske jitne guna ho utna neeche.
const depth = (times: number) => SURFACE + times * FATHOM

// Samudra ki zameen ki line, jo har station pe theek uski gehraai se guzarti hai. Beech mein smooth
// mudti hai, aur neeche tak band hoti hai taaki rang bhara ja sake.
function seabed(depths: number[]): string {
  const step = 100 / depths.length
  const points = depths.map((y, index) => ({ x: step * (index + LINE), y }))
  let path = `M-2 ${points[0].y} L${points[0].x} ${points[0].y}`
  for (let index = 1; index < points.length; index++) {
    const [from, to] = [points[index - 1], points[index]]
    const turn = from.x + step * 0.4 // level until here, so the bed stays clear of the label
    const middle = (turn + to.x) / 2
    path += ` L${turn} ${from.y} C${middle} ${from.y} ${middle} ${to.y} ${to.x} ${to.y}`
  }
  // Past the edges, so that only the seabed itself gets an outline.
  return `${path} L102 ${points.at(-1)!.y} L102 ${HEIGHT + 9} L-2 ${HEIGHT + 9} Z`
}

// Ek line ke neeche ka wazan aur uske upar, daayin taraf likhi limit. Free bhara hua, Pro khokhla, kyunki Pro abhi
// khula nahi hai.
function Sounding({ y, label, plan }: { y: number; label: string; plan: 'Free' | 'Pro' }) {
  return (
    <div className="absolute" style={{ top: y, left: `${LINE * 100}%` }}>
      <span
        className={`absolute size-2.5 -translate-1/2 rounded-full border-2 border-ink ${
          plan === 'Free' ? 'bg-ink' : 'bg-canvas'
        }`}
      />
      <span className="absolute bottom-1.5 left-2 sm:left-2.5 leading-tight whitespace-nowrap">
        <span className="block text-[12px]">{plan}</span>
        <span className="block text-[13.5px] font-semibold sm:text-xl sm:leading-tight">{label}</span>
      </span>
    </div>
  )
}

// Pricing page ki tasveer: chaar limits, Free kitna gehra jaata hai aur Pro kitna. Screen reader ko
// yahi numbers neeche wali table se milte hain, isliye tasveer ka ek hi label hai.
export function DepthProfile() {
  const deep = STATIONS.map(({ free, pro }) => depth(pro / free))
  return (
    <figure>
      <div className="grid grid-cols-4 text-[11.5px] font-medium sm:text-[14px]">
        {STATIONS.map(({ name }) => (
          <p key={name} className="pr-1 pb-2 sm:pl-[14%]">
            {name}
          </p>
        ))}
      </div>
      <div
        role="img"
        aria-label="Each Pro limit drawn as a multiple of the Free one: five times the repositories and total code, three times the files and a little over three times the code in each repository."
        className="relative overflow-hidden border border-frame"
        style={{ height: HEIGHT }}
      >
        <svg
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          aria-hidden="true"
        >
          <rect width="100" height={HEIGHT} className="depth-air" />
          <rect y={SURFACE} width="100" height={HEIGHT} className="depth-shallow" />
          <rect y={depth(1)} width="100" height={HEIGHT} className="depth-deep" />
          <path d={seabed(deep)} className="depth-land" vectorEffect="non-scaling-stroke" />
          <line x2="100" y1={SURFACE} y2={SURFACE} className="depth-surface" vectorEffect="non-scaling-stroke" />
          <line x2="100" y1={depth(1)} y2={depth(1)} className="depth-shelf" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="absolute inset-0 grid grid-cols-4">
          {STATIONS.map(({ name, free, pro, unit }, index) => (
            <div key={name} className="relative">
              <span
                className="absolute w-px bg-ink"
                style={{ left: `${LINE * 100}%`, top: SURFACE, height: FATHOM }}
              />
              <span
                className="absolute border-l border-dashed border-ink"
                style={{ left: `${LINE * 100}%`, top: depth(1), height: deep[index] - depth(1) }}
              />
              <Sounding y={depth(1)} label={fullNumber(free) + unit} plan="Free" />
              <Sounding y={deep[index]} label={fullNumber(pro) + unit} plan="Pro" />
            </div>
          ))}
        </div>
      </div>
      <figcaption className="mt-3 text-[13.5px] text-ink-faint">
        Drawn to scale: twice as deep is twice the limit.
      </figcaption>
    </figure>
  )
}
