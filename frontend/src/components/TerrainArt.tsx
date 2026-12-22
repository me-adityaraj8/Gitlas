/**
 * Pixel art of a contour map, drawn in code: hills from layered noise, a bright
 * line wherever the height crosses a level, and a dotted route between pins.
 * It only decorates, so screen readers skip it.
 */
import { useEffect, useRef } from 'react'

const PIXEL = 4 // screen pixels per drawn pixel
const LEVELS = 11
const SHADES = [
  [9, 8, 6],
  [17, 14, 9],
  [28, 22, 12],
  [43, 33, 16],
  [72, 55, 25],
  [112, 84, 36],
]
// Ordered dithering: a 4x4 pattern that blends two shades without a smooth gradient.
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const ROUTE_MIN_WIDTH = 190 // drawn pixels, about a tablet's width
// Where the route's pins sit, as fractions of the width and height.
const ROUTE = [
  [0.52, 0.8],
  [0.6, 0.56],
  [0.71, 0.66],
  [0.8, 0.36],
  [0.92, 0.24],
]

// Ek grid point ke liye 0 se 1 ka "random" number. Same x, y, seed pe hamesha same aata hai, isliye
// drawing har baar ek jaisi banti hai.
function grain(x: number, y: number, seed: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453
  return value - Math.floor(value)
}

// Grid points ke beech smooth values (value noise): isi se pahaad naram dikhte hain, khurdure nahi.
function noise(x: number, y: number, seed: number): number {
  const left = Math.floor(x)
  const top = Math.floor(y)
  // Seedhi line ko naram S-curve banata hai, taaki grid ke kinaare na dikhein.
  const ease = (t: number) => t * t * (3 - 2 * t)
  const u = ease(x - left)
  const v = ease(y - top)
  const upper = grain(left, top, seed) * (1 - u) + grain(left + 1, top, seed) * u
  const lower = grain(left, top + 1, seed) * (1 - u) + grain(left + 1, top + 1, seed) * u
  return upper * (1 - v) + lower * v
}

// Ek jagah ki oonchai (0 se 1): bade pahaad aur unpe chhote ubhaar mila ke.
function heightAt(x: number, y: number, seed: number): number {
  return (
    noise(x / 62, y / 44, seed) * 0.66 +
    noise(x / 27, y / 21, seed + 9) * 0.25 +
    noise(x / 11, y / 10, seed + 21) * 0.09
  )
}

// Canvas pe pura map banata hai: har pixel ka shade uski oonchai se, contour lines jahan level
// badalta hai, aur `route` ho toh pins aur unke beech dotted raasta.
function paint(canvas: HTMLCanvasElement, seed: number, route: boolean) {
  const context = canvas.getContext('2d')
  const width = Math.ceil(canvas.clientWidth / PIXEL)
  const height = Math.ceil(canvas.clientHeight / PIXEL)
  if (!context || width === 0 || height === 0) return
  canvas.width = width
  canvas.height = height

  const image = context.createImageData(width, height)
  // Us jagah kaunsa contour level hai.
  const levelAt = (x: number, y: number) => Math.floor(heightAt(x, y, seed) * LEVELS)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const level = levelAt(x, y)
      const onLine = level !== levelAt(x + 1, y) || level !== levelAt(x, y + 1)
      const tone = Math.max(0, heightAt(x, y, seed) * 1.7 - 0.36) * (SHADES.length - 1)
      const dither = DITHER[(y % 4) * 4 + (x % 4)] / 16
      const shade = Math.min(SHADES.length - 1, Math.floor(tone + dither) + (onLine ? 1 : 0))
      image.data.set([...SHADES[shade], 255], (y * width + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  // On a phone the route would run behind the headline, so leave it out.
  if (!route || width < ROUTE_MIN_WIDTH) return

  const pins = ROUTE.map(([x, y]) => [Math.round(x * width), Math.round(y * height)])
  context.fillStyle = '#f0c764'
  for (let i = 1; i < pins.length; i++) {
    const [fromX, fromY] = pins[i - 1]
    const [toX, toY] = pins[i]
    const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY))
    for (let step = 0; step < steps; step++) {
      if (step % 5 > 2) continue // the gaps that make it a dotted trail
      const t = step / steps
      const sway = Math.sin(t * Math.PI) * 5 * (i % 2 ? 1 : -1)
      context.fillRect(Math.round(fromX + (toX - fromX) * t + sway), Math.round(fromY + (toY - fromY) * t), 1, 1)
    }
  }
  pins.forEach(([x, y], index) => {
    const size = index === pins.length - 1 ? 6 : 3
    context.fillStyle = 'rgb(240 199 100 / 0.16)'
    context.fillRect(x - size - 3, y - size - 3, size * 2 + 7, size * 2 + 7)
    context.fillStyle = '#f0c764'
    context.fillRect(x - size, y - size, size * 2 + 1, size * 2 + 1)
    context.fillStyle = '#201903'
    context.fillRect(x - size + 2, y - size + 2, size * 2 - 3, size * 2 - 3)
    context.fillStyle = '#ffdb81'
    context.fillRect(x - 1, y - 1, 3, 3)
  })
}

// Contour map ko canvas pe dikhata hai aur size badalne pe dobara banata hai. Landing page ke hero,
// demo ke frame aur aakhri section ke peeche yahi hai.
export function TerrainArt({
  seed = 4,
  route = false,
  className = '',
}: {
  seed?: number
  route?: boolean
  className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => paint(canvas, seed, route))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [seed, route])

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={`absolute inset-0 size-full [image-rendering:pixelated] ${className}`}
    />
  )
}
