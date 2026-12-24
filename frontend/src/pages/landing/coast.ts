/**
 * Words drawn as islands on a sea chart, for the end of the front page.
 *
 *   1. Write the words on a small canvas that nobody sees.
 *   2. For every point, measure how far away the nearest letter is. That distance is the
 *      depth of the water there.
 *   3. A shader, a small program the graphics card runs once for every pixel, turns depth
 *      into colour: land, then shallow water to deep, with a line at every step.
 *   4. When the words change, slide from the old depths to the new ones, so the coast
 *      flows from one name into the next.
 */
import type { Theme } from '../../lib/theme'
import { parseRepoInput } from '../../lib/wiki'

export type Box = { x: number; y: number; width: number; height: number }

/** `scale` is 1 when the letters are 230 pixels tall; small letters get finer coasts. */
type Sea = { depths: Float32Array<ArrayBuffer>; scale: number }

const CELL = 3 // one depth for every 3 pixels; the graphics card fills in between
const DEEP = 260 // deeper than this all looks the same
const LINE_HEIGHT = 0.84
const TAIL = 0.2 // room below the last line for the tail of a p or a q
const SHORTEST = 480 // a line counts as at least this wide, so "a" isn't drawn as tall as the page
export const LETTERS = '700 100px "Instrument Sans Variable"'

// `deep` is the page's own background, so the sea has no edge.
const COLORS = {
  dark: {
    land: '#f4ecd6', coast: '#0d1417', line: '#bfe3ea', deep: '#1c1c1c',
    water: ['#5fc4bd', '#3aa0aa', '#2b7d93', '#235f79', '#1f485d', '#1d3848', '#1b2b36', '#1b2229'],
  },
  light: {
    land: '#f7e7b8', coast: '#0a2027', line: '#3d87a8', deep: '#fafcfb',
    water: ['#8fcde6', '#a6d8ec', '#bbe2f1', '#cfebf5', '#ddf1f8', '#e9f6fa', '#f2f9fb', '#f7fbfb'],
  },
}

// Type ki hui cheez ko chart pe likhne layak lines mein baantta hai: "facebook/" aur "react".
// Poora GitHub link ho toh usme se sirf repo ka naam. Kuch na likha ho toh `title` hi dikhta hai.
export function linesOf(typed: string, title: string[]): string[] {
  const repo = parseRepoInput(typed)
  if (repo) return [`${repo.owner}/`, repo.name]
  const start = typed.trim().slice(0, 24)
  return start ? [start] : title
}

// Har point se sabse paas wale 0 tak ki doori bharta hai. Har point apne padosiyon se poochta hai
// "tum kitne door ho?" aur usme ek kadam jodta hai: ek baar upar se neeche, ek baar neeche se upar.
export function spread(away: Float32Array, columns: number): void {
  const last = away.length - 1
  // `from` wale padosi ke raaste `at` tak pahunchna chhota pade toh wahi doori rakh leta hai.
  const ask = (at: number, from: number, step: number) => {
    if (away[from] + step < away[at]) away[at] = away[from] + step
  }
  for (let i = columns + 1; i <= last; i++) {
    ask(i, i - 1, 0.96)
    ask(i, i - columns, 0.96)
    ask(i, i - columns - 1, 1.36)
    ask(i, i - columns + 1, 1.36)
  }
  for (let i = last - columns - 1; i >= 0; i--) {
    ask(i, i + 1, 0.96)
    ask(i, i + columns, 0.96)
    ask(i, i + columns + 1, 1.36)
    ask(i, i + columns - 1, 1.36)
  }
}

// Shabdon ko chhote canvas pe likh ke har point ki gehraayi nikalta hai: paani mein plus (zameen
// kitni door hai), zameen pe minus (paani kitna door hai). Akshar `box` mein jitne bade aa sakein.
function measure(lines: string[], box: Box, columns: number, rows: number): Sea {
  const page = document.createElement('canvas')
  page.width = columns
  page.height = rows
  const pen = page.getContext('2d')!
  pen.font = LETTERS
  const widest = Math.max(SHORTEST, ...lines.map((line) => pen.measureText(line).width))
  const size = Math.min((box.width / widest) * 100, box.height / (lines.length * LINE_HEIGHT + TAIL))

  pen.font = LETTERS.replace('100px', `${size}px`)
  pen.textAlign = 'center'
  pen.scale(1 / CELL, 1 / CELL)
  lines.forEach((line, index) => {
    const middle = box.y + box.height / 2 + (index - (lines.length - 1) / 2) * size * LINE_HEIGHT
    pen.fillText(line, box.x + box.width / 2, middle + size * 0.35)
  })

  const ink = pen.getImageData(0, 0, columns, rows).data
  const toLand = new Float32Array(columns * rows)
  const toWater = new Float32Array(columns * rows)
  for (let i = 0; i < toLand.length; i++) {
    const land = ink[i * 4 + 3] / 255 // 1 on a letter, 0 beside it, in between on its edge
    toLand[i] = land === 0 ? Infinity : Math.max(0, 0.5 - land)
    toWater[i] = land === 1 ? Infinity : Math.max(0, land - 0.5)
  }
  spread(toLand, columns)
  spread(toWater, columns)
  return {
    depths: toLand.map((away, i) => Math.min(DEEP, (away - toWater[i]) * CELL)),
    scale: Math.min(1.15, Math.max(0.34, size / 230)),
  }
}

// One triangle, large enough to cover the whole canvas.
const EVERYWHERE = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1, 0, 1);
}`

const CHART = `#version 300 es
precision highp float;
uniform sampler2D depths;
uniform float tall, ratio, scale; // canvas height and pixel ratio, and the size of the letters
uniform vec3 land, coast, line, deep, water[8];
out vec4 color;

// Always the same random number for the same place
float chance(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Random numbers, smoothed into hills and hollows
float hills(vec2 p) {
  vec2 square = floor(p), in_it = smoothstep(0., 1., fract(p));
  float top = mix(chance(square), chance(square + vec2(1, 0)), in_it.x);
  float bottom = mix(chance(square + vec2(0, 1)), chance(square + vec2(1, 1)), in_it.x);
  return mix(top, bottom, in_it.y);
}

// Big hills with smaller ones on them, from about -0.5 to 0.5
float rough(vec2 p) {
  return hills(p) * .53 + hills(p * 2. + 7.) * .29 + hills(p * 4.1 + 3.) * .18 - .5;
}

float depthAt(vec2 at) {
  return texture(depths, at * scale / (vec2(textureSize(depths, 0)) * ${CELL}.)).r / scale;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, tall - gl_FragCoord.y) / ratio / scale;
  float depth = depthAt(at);

  // Out at sea, use the average of a circle: it rounds off the creases between letters
  float around = 0.;
  for (float turn = 0.; turn < 6.2; turn += .5236) {
    around += depthAt(at + vec2(cos(turn), sin(turn)) * max(depth, 0.) * .5) / 12.;
  }
  depth = mix(depth, around, smoothstep(4., 26., depth));

  // A ragged coast, and a sea floor that gets more uneven the deeper it lies
  depth += rough(at / 30.) * 13.;
  depth += rough(at / 170. + 11.) * max(depth, 0.) * 1.5;

  // Each step is wider than the one before: 5 units from land, then 13, 24, 39...
  float level = log2(1. + max(depth, 0.) / 13.) * 2.;
  int steps = int(level);
  vec3 sea = steps > 7 ? deep : water[steps];
  float toLine = abs(level - round(level)) / fwidth(level); // in pixels
  float onLine = 1. - smoothstep(.35 * ratio, .35 * ratio + 1., toLine);
  if (level > .5 && level < 8.4) sea = mix(sea, line, onLine * mix(.6, .1, min(level / 6., 1.)));

  float shore = depth * scale * ratio; // roughly, in pixels; so the line varies, like ink
  float thick = .6 * ratio * min(scale * 1.6, 1.);
  color = vec4(mix(land, sea, smoothstep(-.5, .5, shore)), 1);
  color.rgb = mix(color.rgb, coast, .9 * (1. - smoothstep(thick, thick + 1., abs(shore))));
}`

// "#1c1c1c" ko shader ke liye 0 se 1 tak ke teen numbers mein badalta hai.
function rgb(hex: string): number[] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
}

// Canvas pe chart banane ka saaman taiyaar karta hai aur use chalane wale do functions deta hai.
// Browser mein WebGL 2 na ho toh null, tab page seedha likha hua title dikhata hai.
export function createCoast(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2')
  if (!gl) return null

  const program = gl.createProgram()
  for (const [kind, source] of [[gl.VERTEX_SHADER, EVERYWHERE], [gl.FRAGMENT_SHADER, CHART]] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const uniform = (name: string) => gl.getUniformLocation(program, name)

  let sea: Sea = { depths: new Float32Array(), scale: 1 } // as drawn right now
  let words = ''
  let frame = 0

  // Is waqt ki gehraayi ko theme ke rangon mein banata hai.
  function paint(theme: Theme, columns: number, rows: number) {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const wide = Math.round(canvas.clientWidth * ratio)
    const tall = Math.round(canvas.clientHeight * ratio)
    // Setting a canvas's size clears it, even to the same size, so only when it changed.
    if (canvas.width !== wide || canvas.height !== tall) {
      canvas.width = wide
      canvas.height = tall
      gl!.viewport(0, 0, wide, tall)
    }
    gl!.uniform1f(uniform('tall'), tall)
    gl!.uniform1f(uniform('ratio'), ratio)
    gl!.uniform1f(uniform('scale'), sea.scale)
    const { water, ...single } = COLORS[theme]
    for (const [name, hex] of Object.entries(single)) gl!.uniform3fv(uniform(name), rgb(hex))
    gl!.uniform3fv(uniform('water'), water.flatMap(rgb))
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.R16F, columns, rows, 0, gl!.RED, gl!.FLOAT, sea.depths)
    gl!.drawArrays(gl!.TRIANGLES, 0, 3)
  }

  // `lines` ko chart pe laata hai. Pehli baar zameen gehre paani se upar aati hai; shabd badle hon
  // toh purana kinaara behte hue naya ban jaata hai. Sirf theme ya size badla ho toh turant.
  function show(lines: string[], box: Box, theme: Theme) {
    cancelAnimationFrame(frame)
    const columns = Math.ceil(canvas.clientWidth / CELL)
    const rows = Math.ceil(canvas.clientHeight / CELL)
    const goal = measure(lines, box, columns, rows)
    const first = words === ''
    const flows = lines.join() !== words && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    words = lines.join()

    const start = first ? { depths: goal.depths.map(() => DEEP), scale: goal.scale } : sea
    const length = first ? 1500 : 480
    if (!flows || start.depths.length !== goal.depths.length) {
      sea = goal
      paint(theme, columns, rows)
      return
    }
    const began = performance.now()
    // Ek frame: shuru aur aakhir ke beech jitna waqt beeta, utna aage. Ant mein raftaar dheemi.
    function step(now: number) {
      const part = 1 - (1 - Math.min(1, Math.max(0, now - began) / length)) ** 3
      const between = (from: number, to: number) => from + (to - from) * part
      sea = {
        depths: start.depths.map((depth, i) => between(depth, goal.depths[i])),
        scale: between(start.scale, goal.scale),
      }
      paint(theme, columns, rows)
      if (part < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }

  return { show, stop: () => cancelAnimationFrame(frame) }
}
