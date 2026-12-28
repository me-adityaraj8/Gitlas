/**
 * A small relief map of a repository, for its sheet on the Repositories page.
 *
 *   1. layLand gives every main folder a place: the biggest in the middle, the others
 *      around it. A folder with more files gets more land and more hills.
 *   2. drawLand hands the hills to a shader, which works out the height of every pixel,
 *      adds rocks and a ragged coast, and lights it from the top left.
 */
import { rgb, startShader } from './shader'
import type { Theme } from './theme'
import type { Folder } from './types'

export const WIDTH = 800
export const HEIGHT = 500
const DETAIL = 1.6 // pixels per unit, so a map stays sharp on a dense screen
const MOST_HILLS = 72 // 12 folders with 6 hills each
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const MARGIN = { x: 70, y: 62 } // the coast reaches past its hills, and must stay on the sheet
const SUPPORT = /^(\.|tests?\b|docs?\b|examples?\b|spec)/ // folders beside the code itself

export type Hill = { x: number; y: number; width: number; height: number; tint: number }
/** Where a folder's name goes: near the lower shore, so it doesn't cover the summit. */
export type Place = { name: string; x: number; y: number }
/** `seed` makes every repository's coast different, and the same on each visit. */
export type Land = { hills: Hill[]; places: Place[]; seed: number }

// Har folder ka rang number: pehle asli code wale folders, phir tests aur docs, waise hi jaise Map
// page baantta hai. Chhe se zyada folders ho toh baaki sab grey (6).
function tintOf(folders: Folder[]): Map<string, number> {
  const code = folders.filter((folder) => !SUPPORT.test(folder.path))
  const rest = folders.filter((folder) => SUPPORT.test(folder.path))
  return new Map([...code, ...rest].map((folder, index) => [folder.path, Math.min(index, 6)]))
}

// Folders ko sheet pe jagah deta hai: sabse bada beech mein, baaki spiral pe pehli khaali jagah
// mein. Phir sab kuch itna bada ya chhota karta hai ki sheet bhar jaaye, isliye 5 files wala repo
// bhi khaali nahi lagta.
export function layLand(folders: Folder[], seed: number): Land {
  const total = folders.reduce((sum, folder) => sum + folder.files, 0)
  const placed: { folder: Folder; x: number; y: number; radius: number }[] = []
  for (const folder of [...folders].sort((a, b) => b.files - a.files)) {
    const radius = Math.max(0.17, Math.sqrt(folder.files / total)) // tiny folders stay visible
    let at = { x: 0, y: 0 }
    for (let turn = 0; ; turn += 0.05) {
      at = { x: turn * 0.03 * Math.cos(turn + seed), y: turn * 0.019 * Math.sin(turn + seed) }
      if (placed.every((other) => Math.hypot(at.x - other.x, at.y - other.y) > (radius + other.radius) * 0.94)) break
    }
    placed.push({ folder, ...at, radius })
  }

  const left = Math.min(...placed.map((item) => item.x - item.radius))
  const right = Math.max(...placed.map((item) => item.x + item.radius))
  const top = Math.min(...placed.map((item) => item.y - item.radius))
  const bottom = Math.max(...placed.map((item) => item.y + item.radius))
  const scaleX = (WIDTH - MARGIN.x * 2) / (right - left)
  const scaleY = (HEIGHT - MARGIN.y * 2) / (bottom - top)
  const size = Math.min(scaleX, scaleY)
  const stretch = Math.min(scaleX / size, 1.3) // a sheet is wide, so land may be too

  const tints = tintOf(folders)
  const land: Land = { hills: [], places: [], seed }
  for (const { folder, x, y, radius } of placed) {
    const middleX = WIDTH / 2 + (x - (left + right) / 2) * size * stretch
    const middleY = HEIGHT / 2 + (y - (top + bottom) / 2) * size
    land.places.push({ name: folder.path, x: middleX, y: Math.min(HEIGHT - 22, middleY + radius * size * 0.55 + 18) })
    const count = Math.min(6, 1 + Math.floor(Math.sqrt(folder.files) / 1.5))
    for (let index = 0; index < count; index++) {
      const away = radius * size * 0.62 * Math.sqrt(index / count)
      const angle = index * GOLDEN_ANGLE + seed
      land.hills.push({
        x: middleX + Math.cos(angle) * away * stretch,
        y: middleY + Math.sin(angle) * away,
        width: radius * size * (0.58 - 0.05 * Math.min(count, 4)),
        height: (0.62 + 1.25 * radius) * (index === 0 ? 1 : 0.72), // the first is the summit
        tint: tints.get(folder.path)!,
      })
    }
  }
  // Names are shown from the front of the list, so the code itself comes before tests and docs.
  land.places.sort((a, b) => tints.get(a.name)! - tints.get(b.name)!)
  return land
}

const COLORS = {
  dark: {
    tints: ['#1fa394', '#d27a42', '#8d76cc', '#b3923a', '#c76a8a', '#3a9bb4', '#82868e'],
    deep: '#161616', shelf: '#2b2f31', shore: '#e4e2dc', water: '#ffffff', low: '#1a1b1d', high: '#9e9b94',
    snow: '#f3f2ee', contour: '#08080a', light: [0.24, 1.02, 0.5], waterLine: 0.085,
  },
  light: {
    tints: ['#2c9d93', '#dc7a43', '#7f73d8', '#bb9834', '#4893d0', '#72a34d', '#7b8b90'],
    deep: '#e6f0f4', shelf: '#f8fdfe', shore: '#173840', water: '#46829f', low: '#ffffff', high: '#f6f1e6',
    snow: '#ffffff', contour: '#142d34', light: [0.43, 0.66, 0.4], waterLine: 0.24,
  },
}

const RELIEF = `#version 300 es
precision highp float;
uniform vec4 hills[${MOST_HILLS}]; // x, y, width, height
uniform float hillTints[${MOST_HILLS}];
uniform int count;
uniform float seed, waterLine;
uniform vec3 tints[7], deep, shelf, shore, water, low, high, snow, contour, light;
out vec4 color;
const float SEA = .23;

// Always the same random number for the same place
float chance(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 square = floor(p), part = fract(p);
  part = part * part * part * (part * (part * 6. - 15.) + 10.);
  float top = mix(chance(square), chance(square + vec2(1, 0)), part.x);
  float bottom = mix(chance(square + vec2(0, 1)), chance(square + vec2(1, 1)), part.x);
  return mix(top, bottom, part.y);
}

// Noise at several sizes on top of each other: big swells first, then smaller ones
float layered(vec2 p, int layers) {
  float sum = 0., total = 0., strength = .5;
  for (int i = 0; i < layers; i++) {
    sum += noise(p) * strength;
    total += strength;
    strength *= .51;
    p = mat2(1.62, 1.21, -1.21, 1.62) * p + vec2(17.3, 9.1);
  }
  return sum / total;
}

// The same with sharp edges, for mountain ridges
float ridges(vec2 p) {
  float sum = 0., strength = .5, weight = 1.;
  for (int i = 0; i < 5; i++) {
    float value = 1. - abs(2. * noise(p) - 1.);
    value *= value * weight;
    weight = clamp(value * 1.6, 0., 1.);
    sum += value * strength;
    strength *= .51;
    p = mat2(1.62, 1.21, -1.21, 1.62) * p + vec2(17.3, 9.1);
  }
  return sum;
}

// Height of the land at a point, and the colour of the folder it belongs to
float heightAt(vec2 at, out vec3 folder) {
  vec2 p = at + seed * 211.;
  vec2 bent = at + (vec2(layered(p / 125., 2), layered(p / 125. + 70., 2)) - .5) * 96.
                 + (vec2(layered(p / 36. + 50., 4), layered(p / 36. + 80., 4)) - .5) * 44.;
  float sum = 0., total = 1e-9;
  folder = vec3(0);
  for (int i = 0; i < count; i++) {
    vec2 away = (bent - hills[i].xy) / hills[i].z;
    float d = dot(away, away) / 2.;
    float value = hills[i].w * (.55 * exp(-d) + .45 * exp(-1.55 * sqrt(d))) * smoothstep(14., 10., d);
    sum += pow(value, 2.4);
    float share = pow(value, 4.8);
    folder += tints[int(hillTints[i])] * share;
    total += share;
  }
  folder /= total;
  float land = pow(sum, 1. / 2.4);
  float rolling = (layered(p / 34. + 9., 4) - .5) * .17 * smoothstep(.02, .2, land);
  float rocks = (ridges((p * 2.8 + bent - at) / 207.) - .34) * .62 * smoothstep(.3, 1.15, land) * min(1.3, land);
  return land + rolling + rocks;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, ${HEIGHT}. * ${DETAIL} - gl_FragCoord.y) / ${DETAIL};
  vec3 folder, unused;
  float value = heightAt(at, folder);
  vec2 slope = vec2(heightAt(at + vec2(1, 0), unused), heightAt(at + vec2(0, 1), unused)) - value;
  float steep = max(length(slope), 1e-5);

  if (value > SEA) {
    float up = clamp((value - SEA) / 1.5, 0., 1.);
    color.rgb = mix(mix(folder, low, .3), mix(folder, high, .5), smoothstep(.05, .5, up));
    color.rgb = mix(color.rgb, snow, smoothstep(.62, .8, up));
    vec2 tilt = -slope * 62.;
    float sun = clamp((dot(tilt, vec2(-.6, -.66)) + .62) / length(vec3(tilt, 1)), 0., 1.);
    color.rgb *= light.x + light.y * sun;
    float level = (value - SEA) / .13;
    float toLine = abs(level - round(level)) * .13 / steep;
    color.rgb = mix(color.rgb, contour, .3 * (1. - smoothstep(.2, .9, toLine)));
  } else {
    color.rgb = mix(deep, shelf, pow(clamp(value / SEA, 0., 1.), 1.5));
    float far = 0.;
    for (int i = 0; i < count; i++) far += hills[i].w * exp(-length(at - hills[i].xy) / 105.);
    float level = log2(max(far, 1e-6)) * 2.2 + (layered((at + seed * 90.) / 90., 3) - .5) * 1.6;
    float toLine = abs(level - round(level)) / max(fwidth(level), 1e-5);
    color.rgb = mix(color.rgb, water, waterLine * (1. - smoothstep(.3, 1.2, toLine)));
  }
  color.rgb = mix(color.rgb, shore, .78 * (1. - smoothstep(.3, 1.1, abs(value - SEA) / steep)));
  color.a = 1.;
}`

type Painter = { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; program: WebGLProgram }
let painter: Painter | null | undefined // undefined until the first map is drawn

// Ek hi chhupa hua WebGL canvas jo saare maps banata hai. Browser ek page pe zyada WebGL canvas
// nahi chalne deta, isliye har sheet ko alag nahi milta.
function getPainter(): Painter | null {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * DETAIL
  canvas.height = HEIGHT * DETAIL
  const gl = canvas.getContext('webgl2')
  const program = gl && startShader(gl, RELIEF)
  return gl && program ? { canvas, gl, program } : null
}

// Land ko theme ke rangon mein `target` canvas pe banata hai. WebGL na ho toh canvas khaali rehta
// hai aur peeche ka samundar dikhta hai; naam aur links phir bhi chalte hain.
export function drawLand(target: HTMLCanvasElement, land: Land, theme: Theme): void {
  if (!painter || painter.gl.isContextLost()) painter = getPainter()
  if (!painter) return
  const { canvas, gl, program } = painter
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const { tints, light, waterLine, ...single } = COLORS[theme]
  for (const [name, hex] of Object.entries(single)) gl.uniform3fv(uniform(name), rgb(hex))
  gl.uniform3fv(uniform('tints'), tints.flatMap(rgb))
  gl.uniform3fv(uniform('light'), light)
  gl.uniform1f(uniform('waterLine'), waterLine)
  gl.uniform1f(uniform('seed'), land.seed)
  gl.uniform1i(uniform('count'), land.hills.length)
  gl.uniform4fv(uniform('hills'), land.hills.flatMap((hill) => [hill.x, hill.y, hill.width, hill.height]))
  gl.uniform1fv(uniform('hillTints'), land.hills.map((hill) => hill.tint))
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.drawArrays(gl.TRIANGLES, 0, 3)

  // Shrink it here to the size it is shown at: the browser's own shrinking breaks thin lines up.
  const ratio = Math.min(window.devicePixelRatio, 2)
  target.width = Math.min(canvas.width, target.clientWidth * ratio)
  target.height = (target.width / WIDTH) * HEIGHT
  const pen = target.getContext('2d')
  if (!pen) return
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(canvas, 0, 0, target.width, target.height)
}
