/**
 * Contour lines, like the depth lines on a nautical chart, for the landing and
 * sign-in pages. Drawn once from a few made-up hills; the colour follows the theme.
 */

const COLUMNS = 150
const ROWS = 75
const CELL = 10 // size of one grid cell in the SVG's own units

// Each hill: centre x and y (0 to 1), how wide it spreads, and how high it is.
const HILLS = [
  [0.12, 0.25, 0.2, 1],
  [0.34, 0.85, 0.24, 0.8],
  [0.55, 0.2, 0.16, 0.65],
  [0.78, 0.62, 0.26, 1.1],
  [0.95, 0.1, 0.18, 0.8],
  [0.62, 0.95, 0.12, 0.4],
]

// Kisi jagah ki "oonchai": saari hills ka jod. Contour line wahan banti hai jahan yeh barabar ho.
function heightAt(column: number, row: number): number {
  return HILLS.reduce((sum, [x, y, spread, height]) => {
    const dx = (column / COLUMNS - x) * 2 // the drawing is twice as wide as it is tall
    const dy = row / ROWS - y
    return sum + height * Math.exp(-(dx * dx + dy * dy) / (2 * spread * spread))
  }, 0)
}

// Ek oonchai ki poori contour line banata hai (marching squares): har chhote cell ke jin do
// kinaaron ko line kaatti hai, unhe seedhi rekha se jod deta hai.
function contourPath(level: number): string {
  let path = ''
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const corners = [
        [column, row],
        [column + 1, row],
        [column + 1, row + 1],
        [column, row + 1],
      ]
      const crossings: string[] = []
      corners.forEach(([x, y], index) => {
        const [nextX, nextY] = corners[(index + 1) % 4]
        const here = heightAt(x, y) - level
        const next = heightAt(nextX, nextY) - level
        if (here > 0 === next > 0) return
        const part = here / (here - next) // where along the side the line crosses
        const crossX = (x + (nextX - x) * part) * CELL
        const crossY = (y + (nextY - y) * part) * CELL
        crossings.push(`${crossX.toFixed(1)} ${crossY.toFixed(1)}`)
      })
      for (let i = 0; i + 1 < crossings.length; i += 2) path += `M${crossings[i]}L${crossings[i + 1]}`
    }
  }
  return path
}

// Worked out once, when the first page that uses it loads.
const LINES = Array.from({ length: 18 }, (_, index) => contourPath(0.08 + index * 0.06))

// Contour lines ka background. Asli chart ki tarah har paanchvi line thodi moti hai. Sirf sajawat
// hai, isliye screen reader se chhupa hai.
export function ContourArt({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${COLUMNS * CELL} ${ROWS * CELL}`}
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none absolute inset-0 size-full stroke-contour ${className}`}
      fill="none"
      aria-hidden="true"
    >
      {LINES.map((path, index) => (
        <path
          key={index}
          d={path}
          strokeWidth={index % 5 === 0 ? 1.5 : 0.75}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}
