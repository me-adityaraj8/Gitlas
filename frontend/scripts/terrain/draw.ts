/**
 * Draws the relief map on the landing page from a repository's real import graph.
 * Every file is a hill, and the more files import it, the higher it stands; every
 * folder is an island or a region of one.
 *
 * It isn't part of the site. With `npm run dev` running, open /scripts/terrain/ and
 * save what it makes:
 *   terrain-dark.webp and terrain-light.webp  into src/assets/
 *   flask.json (where each file ended up)     into src/data/
 * Then open /scripts/terrain/?detail=1 for the half-size pictures small screens load,
 * and save those as terrain-dark-small.webp and terrain-light-small.webp.
 */
import graph from './graph.json'

type RGB = [number, number, number]
type Anchor = 'start' | 'middle' | 'end' // which part of a name sits on its point
type Island = {
  folder: string
  at: [number, number] // where its files gather
  gap: number // room around each file
  tint: number // which folder colour, 1 to 6
  stretch?: number // wider than tall
  name: [number, number, Anchor] // where the folder's name is written
}
type Hill = { path: string; importers: number; island: Island; x: number; y: number; height: number; width: number }

const WIDTH = 1600
const HEIGHT = 900
const params = new URLSearchParams(location.search)
const DETAIL = Number(params.get('detail') ?? 2) // pixels per unit
const SEED = Number(params.get('seed') ?? 8)

const ISLANDS: Island[] = [
  { folder: 'src/flask', at: [1110, 432], gap: 80, tint: 1, stretch: 1.3, name: [905, 268, 'end'] },
  { folder: 'src/flask/json', at: [1318, 588], gap: 68, tint: 4, name: [1462, 586, 'start'] },
  { folder: 'src/flask/sansio', at: [886, 610], gap: 72, tint: 3, name: [858, 772, 'end'] },
  { folder: 'tests', at: [1432, 172], gap: 44, tint: 2, stretch: 1.5, name: [1262, 112, 'end'] },
  { folder: 'tests/test_apps', at: [996, 100], gap: 40, tint: 5, stretch: 1.6, name: [868, 84, 'end'] },
  { folder: 'tests/type_check', at: [1540, 410], gap: 42, tint: 6, name: [1584, 350, 'end'] },
  { folder: 'examples/tutorial', at: [1046, 806], gap: 48, tint: 6, stretch: 1.5, name: [922, 846, 'end'] },
  { folder: 'examples/celery', at: [1300, 806], gap: 44, tint: 5, name: [1368, 842, 'start'] },
  { folder: 'examples/javascript', at: [1512, 726], gap: 44, tint: 2, name: [1584, 800, 'end'] },
  { folder: 'docs', at: [806, 238], gap: 40, tint: 4, name: [732, 222, 'end'] },
]

const THEMES = {
  dark: {
    tints: ['#1fa394', '#d27a42', '#8d76cc', '#b3923a', '#c76a8a', '#3a9bb4'],
    deep: '#161616', shelf: '#2b2f31', shore: '#e4e2dc', water: '#ffffff',
    low: ['#1a1b1d', 0.4], high: ['#9e9b94', 0.55], snow: '#f3f2ee',
    contour: '#08080a', shadow: ['#060607', 0.6], light: [0.2, 0.98, 0.5], steepness: 70, waterLine: 0.075,
  },
  light: {
    tints: ['#2c9d93', '#dc7a43', '#7f73d8', '#bb9834', '#4893d0', '#72a34d'],
    deep: '#e6f0f4', shelf: '#f8fdfe', shore: '#173840', water: '#46829f',
    low: ['#ffffff', 0.4], high: ['#f6f1e6', 0.6], snow: '#ffffff',
    contour: '#142d34', shadow: ['#7896a2', 0.4], light: [0.43, 0.66, 0.4], steepness: 56, waterLine: 0.24,
  },
} as const
type Theme = keyof typeof THEMES

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const mix = (a: RGB, b: RGB, part: number): RGB => [
  a[0] + (b[0] - a[0]) * part,
  a[1] + (b[1] - a[1]) * part,
  a[2] + (b[2] - a[2]) * part,
]
const rgb = (hex: string): RGB => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as RGB

// 0 se 1 tak naram chadhaai: `from` se pehle 0, `to` ke baad 1.
function ramp(from: number, to: number, value: number): number {
  const part = clamp((value - from) / (to - from))
  return part * part * (3 - 2 * part)
}

// Har baar wahi "random" numbers deta hai, taaki picture dobara banao toh bilkul same bane.
let seed = SEED
function random(): number {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

// Value noise: grid ke har kone pe ek random number, beech mein naram milawat. Isse hi kinaare aur
// pahaad kudrati lagte hain.
const lattice = Float32Array.from({ length: 65536 }, random)
function noise(x: number, y: number): number {
  const column = Math.floor(x)
  const row = Math.floor(y)
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const across = ease(x - column)
  const down = ease(y - row)
  const at = (c: number, r: number) => lattice[(c & 255) + (r & 255) * 256]
  const top = at(column, row) + (at(column + 1, row) - at(column, row)) * across
  const bottom = at(column, row + 1) + (at(column + 1, row + 1) - at(column, row + 1)) * across
  return top + (bottom - top) * down
}

// Kai naap ke noise ko jodta hai: pehle bade ubhaar, phir unpe chhote. `sharp` ho toh dhaar jaisi
// pahaadi lakeerein (ridges) banti hain.
function layered(x: number, y: number, layers: number, sharp = false): number {
  let sum = 0
  let total = 0
  let strength = 0.5
  let weight = 1
  for (let layer = 0; layer < layers; layer++) {
    let value = noise(x, y)
    if (sharp) {
      value = (1 - Math.abs(2 * value - 1)) ** 2 * weight
      weight = clamp(value * 1.6)
    }
    sum += value * strength
    total += strength
    strength *= 0.51
    ;[x, y] = [x * 1.62 - y * 1.21 + 17.3, x * 1.21 + y * 1.62 + 9.1]
  }
  return sum / total
}

// Kisi jagah ko thoda khiska deta hai. Gol pahaadiyon ko isi se tedhe-medhe kinaare milte hain.
function bend(x: number, y: number): [number, number] {
  return [
    x + (layered(x / 125, y / 125, 2) - 0.5) * 104 + (layered(x / 36 + 50, y / 36, 4) - 0.5) * 40,
    y + (layered(x / 125 + 70, y / 125 + 30, 2) - 0.5) * 104 + (layered(x / 36, y / 36 + 80, 4) - 0.5) * 40,
  ]
}

// Har file ko uske folder ke island pe jagah deta hai: zyada import hone wali beech mein, baaki
// uske chaaron taraf. Phir sab ek doosre ko itna dhakelti hain ki koi kisi pe na chadhe.
function placeHills(): Hill[] {
  const importers = new Map<string, number>()
  for (const file of graph.files) for (const to of file.imports) importers.set(to, (importers.get(to) ?? 0) + 1)
  const most = Math.max(...importers.values())
  const islandOf = (path: string) =>
    ISLANDS.filter((island) => path.startsWith(`${island.folder}/`)).sort((a, b) => b.folder.length - a.folder.length)[0]

  const hills = graph.files.map((file): Hill => {
    const count = importers.get(file.path) ?? 0
    const island = islandOf(file.path)
    return {
      path: file.path, importers: count, island, x: 0, y: 0,
      height: 0.5 + 1.75 * (count / most) ** 0.6,
      width: island.gap * 0.44 + 34 * Math.sqrt(count / most),
    }
  })
  for (const island of ISLANDS) {
    const stretch = island.stretch ?? 1
    hills
      .filter((hill) => hill.island === island)
      .sort((a, b) => b.importers - a.importers)
      .forEach((hill, index) => {
        const angle = index * 2.4 + island.at[0]
        const distance = island.gap * 0.56 * Math.sqrt(index)
        hill.x = island.at[0] + Math.cos(angle) * distance * stretch + (random() - 0.5) * island.gap * 0.5
        hill.y = island.at[1] + (Math.sin(angle) * distance) / Math.sqrt(stretch) + (random() - 0.5) * island.gap * 0.5
      })
  }
  const top = (island: Island) => island.folder.split('/').slice(0, 2).join('/')
  for (let round = 0; round < 300; round++) {
    for (const a of hills) {
      for (const b of hills) {
        if (a === b) continue
        const dx = (a.x - b.x) * 0.82
        const dy = (a.y - b.y) * 1.15
        const distance = Math.hypot(dx, dy) || 1
        const apart =
          a.island === b.island
            ? a.island.gap * (1 + 0.35 * Math.sqrt(Math.max(a.importers, b.importers) / most))
            : (a.island.gap + b.island.gap) * (top(a.island) === top(b.island) ? 0.52 : 0.95)
        if (distance >= apart) continue
        const push = ((apart - distance) / distance) * 0.2
        a.x += dx * push
        a.y += dy * push
      }
    }
    for (const hill of hills) {
      hill.x += (hill.island.at[0] - hill.x) * 0.006
      hill.y += (hill.island.at[1] - hill.y) * 0.012
    }
  }
  return hills
}

const COLUMNS = WIDTH * DETAIL + 2
const ROWS = HEIGHT * DETAIL + 2
const SEA_LEVEL = 0.23

// Poore map ki oonchai nikaalta hai: har pixel pe aas-paas ki pahaadiyon ka asar, upar se noise.
// `tint` yaad rakhta hai ki us jagah kaunse folder ka rang kitna hai.
function buildLand(hills: Hill[]) {
  const height = new Float32Array(COLUMNS * ROWS)
  const smooth = new Float32Array(COLUMNS * ROWS) // the same land without rocks, for shadows on the sea
  const depth = new Float32Array(COLUMNS * ROWS) // reaches far out, for the lines on open water
  const tint = ISLANDS.map(() => new Float32Array(COLUMNS * ROWS))
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const at = row * COLUMNS + column
      const x = column / DETAIL
      const y = row / DETAIL
      const [bentX, bentY] = bend(x, y)
      let sum = 0
      let far = 0
      for (const hill of hills) {
        const dx = bentX - hill.x
        const dy = bentY - hill.y
        const distance = (dx * dx + dy * dy) / (2 * hill.width * hill.width)
        far += hill.height * Math.exp(-Math.hypot(x - hill.x + (bentX - x) * 1.5, y - hill.y + (bentY - y) * 1.5) / 105)
        if (distance > 14) continue
        const edge = distance > 12 ? (14 - distance) / 2 : 1
        const value = hill.height * edge * (0.55 * Math.exp(-distance) + 0.45 * Math.exp(-1.55 * Math.sqrt(distance)))
        sum += value ** 2.4
        tint[ISLANDS.indexOf(hill.island)][at] += value ** 4.8
      }
      const land = sum ** (1 / 2.4)
      smooth[at] = land
      depth[at] = far
      const rolling = (layered(x / 34 + 9, y / 34 + 4, 4) - 0.5) * 0.17 * ramp(0.02, 0.2, land)
      const rocks =
        (layered((x * 2.8 + bentX - x) / 207, (y * 2.8 + bentY - y) / 207, 5, true) - 0.34) *
        0.7 * ramp(0.3, 1.15, land) * Math.min(1.3, land)
      height[at] = land + rolling + rocks
    }
  }
  return { height, smooth, depth, tint }
}

// Har point ke aas-paas ka ausat (box blur). Isse pata chalta hai kya apne aas-paas se ubhra hua
// hai aur kya daba hua, aur ubhri cheezein thodi roshan dikhti hain.
function blur(source: Float32Array, radius: number): Float32Array {
  const pass = (input: Float32Array, step: number, lines: number, lineStep: number, length: number) => {
    const output = new Float32Array(input.length)
    for (let line = 0; line < lines; line++) {
      const start = line * lineStep
      let sum = 0
      for (let i = -radius; i < length; i++) {
        sum += input[start + Math.min(length - 1, i + radius) * step]
        if (i - radius - 1 >= 0) sum -= input[start + (i - radius - 1) * step]
        if (i >= 0) output[start + i * step] = sum / (Math.min(length - 1, i + radius) - Math.max(0, i - radius) + 1)
      }
    }
    return output
  }
  return pass(pass(source, 1, ROWS, COLUMNS, COLUMNS), COLUMNS, COLUMNS, 1, ROWS)
}

// Oonchai ko rang mein badalta hai: neeche folder ka rang, upar patthar, sabse upar barf. Roshni
// upar-left se aati hai; jo dhalaan us taraf hai woh chamakti hai. Contour lines aur kinaara bhi
// yahin banta hai.
function paint(land: ReturnType<typeof buildLand>, theme: Theme): HTMLCanvasElement {
  const look = THEMES[theme]
  const { height, smooth, depth, tint } = land
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * DETAIL
  canvas.height = HEIGHT * DETAIL
  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, canvas.height)
  const average = blur(height, Math.round(5 * DETAIL))
  const shadowRows = Math.round(9 * DETAIL)
  const shadowColumns = Math.round(8 * DETAIL)
  const highest = height.reduce((best, value) => Math.max(best, value), 0)
  const tints = ISLANDS.map((island) => rgb(look.tints[island.tint - 1]))
  // How much of a line `width` units wide covers a pixel `away` units from its middle.
  const line = (away: number, width: number) => clamp((width / 2 - away) * DETAIL + 0.5)

  for (let row = 0; row < canvas.height; row++) {
    for (let column = 0; column < canvas.width; column++) {
      const at = row * COLUMNS + column
      const value = height[at]
      const slopeX = ((height[at + 1] - height[column ? at - 1 : at]) * DETAIL) / 2
      const slopeY = ((height[at + COLUMNS] - height[row ? at - COLUMNS : at]) * DETAIL) / 2
      const slope = Math.max(Math.hypot(slopeX, slopeY), 1e-6)
      let color: RGB
      if (value > SEA_LEVEL) {
        const up = (value - SEA_LEVEL) / (highest - SEA_LEVEL)
        let folder: RGB = [0, 0, 0]
        let total = 0
        tint.forEach((share, index) => {
          if (!share[at]) return
          total += share[at]
          folder = [0, 1, 2].map((c) => folder[c] + tints[index][c] * share[at]) as RGB
        })
        folder = folder.map((c) => c / total) as RGB
        const low = mix(folder, rgb(look.low[0]), look.low[1])
        const high = mix(folder, rgb(look.high[0]), look.high[1])
        const above = value - average[at]
        color = mix(mix(low, high, ramp(0.05, 0.46, up)), rgb(look.snow), ramp(0.5, 0.7, up + above * 1.4))

        const [nx, ny] = [-slopeX * look.steepness, -slopeY * look.steepness]
        const facing = clamp((nx * -0.6 + ny * -0.66 + 0.62) / Math.hypot(nx, ny, 1))
        const [ambient, sun, crest] = look.light
        const shade = ambient + sun * facing + crest * (clamp(0.5 + above * 5.5, 0.1, 1.2) - 0.5)
        color = [color[0] * shade * 1.02, color[1] * shade, color[2] * shade * (facing < 0.5 ? 1.05 : 0.98)]

        const step = (value - SEA_LEVEL) / 0.13
        const main = Math.round(step) % 4 === 0
        const away = (Math.abs(step - Math.round(step)) * 0.13) / slope
        const strength = (main ? 0.5 : 0.3) * (up > 0.5 ? 0.5 : 1)
        color = mix(color, rgb(look.contour), line(away, main ? 1.1 : 0.7) * strength)
      } else {
        const shallow = clamp(value / SEA_LEVEL)
        color = mix(rgb(look.deep), rgb(look.shelf), shallow ** 1.5)
        const from = Math.max(0, row - shadowRows) * COLUMNS + Math.max(0, column - shadowColumns)
        color = mix(color, rgb(look.shadow[0]), clamp((smooth[from] - SEA_LEVEL * 0.75) / 0.3) * look.shadow[1])

        const far = depth[at]
        const farX = ((depth[at + 1] - depth[column ? at - 1 : at]) * DETAIL) / 2
        const farY = ((depth[at + COLUMNS] - depth[row ? at - COLUMNS : at]) * DETAIL) / 2
        const level = Math.log2(Math.max(far, 1e-6)) * 2.2
        const spread = (Math.hypot(farX, farY) / Math.max(far, 1e-6)) * 1.4427 * 2.2
        const away = Math.abs(level - Math.round(level)) / Math.max(spread, 1e-6)
        color = mix(color, rgb(look.water), line(away, 0.9) * look.waterLine)
      }
      color = mix(color, rgb(look.shore), line(Math.abs(value - SEA_LEVEL) / slope, 1.25) * 0.78)
      image.data.set([color[0], color[1], color[2], 255], (row * canvas.width + column) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return canvas
}

// `bend` pahaadi ko thoda khiska deta hai, isliye file ka nishaan bhi wahin le jaata hai jahan
// pahaadi sach mein bani hai.
function whereItEndedUp(hill: Hill): [number, number] {
  let [x, y] = [hill.x, hill.y]
  for (let round = 0; round < 40; round++) {
    const [bentX, bentY] = bend(x, y)
    x += (hill.x - bentX) / 2
    y += (hill.y - bentY) / 2
  }
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10]
}

type Side = 'right' | 'left' | 'above' | 'below'
const LETTER = 7.3 // how wide one letter of a file name is on the map
const NAMED = 5 // files with at least this many importers have their name written

// File ka chhota naam: "app.py". Sab "__init__.py" ek jaise dikhte hain, isliye unke saath folder
// bhi likhte hain.
function shortName(path: string): string {
  return path.split('/').slice(path.endsWith('__init__.py') ? -2 : -1).join('/')
}

// Bade shehron ki tarah sirf zaroori files ke naam likhta hai. Har naam ke liye chaar jagah try
// karta hai aur pehli khaali jagah chunta hai, taaki naam ek doosre pe na chadhein.
function placeNames(hills: Hill[], spots: [number, number][]): (Side | undefined)[] {
  type Box = [left: number, top: number, right: number, bottom: number]
  const taken: Box[] = spots.map(([x, y]) => [x - 5, y - 5, x + 5, y + 5])
  const sides: (Side | undefined)[] = hills.map(() => undefined)
  const order = hills.map((_, index) => index).filter((index) => hills[index].importers >= NAMED)
  for (const index of order.sort((a, b) => hills[b].importers - hills[a].importers)) {
    const [x, y] = spots[index]
    const length = shortName(hills[index].path).length * LETTER
    const options: [Side, Box][] = [
      ['right', [x + 7, y - 7, x + 9 + length, y + 7]],
      ['left', [x - 9 - length, y - 7, x - 7, y + 7]],
      ['above', [x - length / 2, y - 22, x + length / 2, y - 8]],
      ['below', [x - length / 2, y + 8, x + length / 2, y + 22]],
    ]
    const free = options.find(([, box]) =>
      taken.every((other) => box[2] < other[0] || box[0] > other[2] || box[3] < other[1] || box[1] > other[3]),
    )
    if (!free) continue
    sides[index] = free[0]
    taken.push(free[1])
  }
  return sides
}

// Sab kuch banata hai aur har cheez ke liye ek download link page pe rakhta hai.
async function run() {
  const hills = placeHills()
  const land = buildLand(hills)
  const spots = hills.map(whereItEndedUp)
  const names = placeNames(hills, spots)
  const data = {
    repo: graph.repo,
    commit: graph.commit,
    files: graph.files.map((file, index) => ({ ...file, x: spots[index][0], y: spots[index][1], name: names[index] })),
    folders: ISLANDS.map(({ folder, name: [x, y, anchor] }) => ({ folder, x, y, anchor })),
  }
  const links: [string, Blob][] = [['flask.json', new Blob([JSON.stringify(data)], { type: 'application/json' })]]
  for (const theme of Object.keys(THEMES) as Theme[]) {
    const canvas = paint(land, theme)
    document.body.append(canvas)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.86))
    if (blob) links.push([`terrain-${theme}.webp`, blob])
  }
  for (const [name, blob] of links) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = name
    link.textContent = `Save ${name} (${Math.round(blob.size / 1024)} KB)`
    document.getElementById('status')!.before(link)
  }
  document.getElementById('status')!.textContent = 'Done.'
}

void run()
