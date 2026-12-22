/** Small pixel drawings for the landing page, each written out as rows of letters. */

// "." is empty; the other letters pick a colour below.
const COLORS: Record<string, string> = { d: '#7a5418', g: '#dba844', l: '#ffdf8f', k: '#201903' }

const DRAWINGS = {
  compass: [
    '....dddddd....',
    '..ddggggggdd..',
    '.dggllllllggd.',
    '.dgllllllkkgd.',
    'dgllllllkkklgd',
    'dglllllkkkllgd',
    'dgllllkkklllgd',
    'dglllgggkkllgd',
    'dgllgggglllLgd',
    'dglggggllllLgd',
    '.dggglllllLgd.',
    '.dggllllllggd.',
    '..ddggggggdd..',
    '....dddddd....',
  ],
  pin: [
    '...dddddd...',
    '..dggggggd..',
    '.dgllggggGd.',
    'dgllgkkgggGd',
    'dglgkkkkggGd',
    'dgggkkkkggGd',
    'dggggkkgggGd',
    '.dggggggggd.',
    '..dggggggd..',
    '...dggggd...',
    '....dggd....',
    '.....dd.....',
    '..dddddddd..',
  ],
  map: [
    'ddddd.....ddddd',
    'dggggdddddggggd',
    'dgggglllllggggd',
    'dgggglllllkgkgd',
    'dgggglllllgkggd',
    'dggggllklkkgkgd',
    'dggggklllllgggd',
    'dgkkglllllggggd',
    'dkggglllllggggd',
    'dgggglllllggggd',
    'dddddlllllddddd',
    '.....ddddd.....',
  ],
  lens: [
    '...ddddd......',
    '..dgllggd.....',
    '.dglkkkkgd....',
    'dglkkkkkkgd...',
    'dglkkllkkgd...',
    'dggkkllkkgd...',
    'dggkkkkkkgd...',
    '.dggkkkkgd....',
    '..dgggggdgd...',
    '...dddddggld..',
    '.........dgld.',
    '..........dggd',
    '...........dd.',
  ],
}

export type PixelDrawing = keyof typeof DRAWINGS

// Upar ki rows of letters ko SVG squares mein badalta hai: har akshar ek pixel. Image file ki
// zaroorat nahi, aur kisi bhi size pe saaf dikhta hai. Sirf sajawat hai, isliye aria-hidden.
export function PixelIcon({ name, className = '' }: { name: PixelDrawing; className?: string }) {
  const rows = DRAWINGS[name]
  return (
    <svg
      viewBox={`0 0 ${rows[0].length} ${rows.length}`}
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {rows.flatMap((row, y) =>
        [...row].map((letter, x) =>
          letter === '.' ? null : (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={COLORS[letter.toLowerCase()]} />
          ),
        ),
      )}
    </svg>
  )
}
