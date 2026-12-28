import { expect, it } from 'vitest'
import { HEIGHT, WIDTH, layLand } from './relief'

const folder = (path: string, files: number) => ({ path, files, lines: files * 50 })
const FLASK = [folder('docs', 80), folder('tests', 40), folder('src', 25), folder('(root)', 6), folder('.github', 3)]

it('keeps every hill and name on the sheet, for one folder or twelve', () => {
  const twelve = Array.from({ length: 12 }, (_, index) => folder(`part${index}`, 1 + index ** 3))
  for (const folders of [[folder('(root)', 1)], FLASK, twelve]) {
    for (const seed of [1, 7, 4321]) {
      const { hills, places } = layLand(folders, seed)
      expect(places).toHaveLength(folders.length)
      for (const { x, y } of [...hills, ...places]) {
        expect(x > 0 && x < WIDTH && y > 0 && y < HEIGHT).toBe(true)
      }
    }
  }
})

it('gives the most hills to the folder with the most files', () => {
  const { hills } = layLand(FLASK, 1)
  const hillsOf = (tint: number) => hills.filter((hill) => hill.tint === tint).length
  expect(hillsOf(2)).toBeGreaterThan(hillsOf(1)) // docs, then (root)
})

it('colours and names the code before docs and tests, however small it is', () => {
  const { places } = layLand(FLASK, 1)
  expect(places.map((place) => place.name)).toEqual(['src', '(root)', 'docs', 'tests', '.github'])
})

it('draws the same land for the same repository on every visit', () => {
  expect(layLand(FLASK, 5)).toEqual(layLand(FLASK, 5))
  expect(layLand(FLASK, 5)).not.toEqual(layLand(FLASK, 6))
})
