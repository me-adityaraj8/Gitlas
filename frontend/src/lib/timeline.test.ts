import { describe, expect, it } from 'vitest'

import { changesBetween, chartIslands, coast, lanesAt, linkCount } from './timeline'
import type { Stop } from './timeline'
import type { GraphFile } from './types'

const file = (path: string, imports: string[] = []): GraphFile => ({ path, role: 'library', imports })
const stop = (label: string, ...files: GraphFile[]): Stop => ({ label, date: '2024-01-01T00:00:00Z', files })

const V1 = stop('v1', file('shop/main.py'), file('shop/db.py'))
const V2 = stop('v2', file('shop/main.py', ['shop/db.py', 'web/view.js', 'gone.py']), file('shop/db.py'), file('web/view.js'))
const V3 = stop('v3', file('src/main.py', ['web/view.js']), file('web/view.js'), file('web/new.js'))

describe('chartIslands', () => {
  it('gives every file that ever existed one spot, oldest in the middle', () => {
    const chart = chartIslands([V2, stop('v3', ...V2.files, file('web/about.js'), file('web/zoom.js'))])
    const web = chart.islands.find((island) => island.name === 'web')!
    expect(web.spots.map((spot) => [spot.path, spot.first])).toEqual([
      ['web/view.js', 0],
      ['web/about.js', 1],
      ['web/zoom.js', 1],
    ])
    const distances = web.spots.map((spot) => Math.hypot(spot.x, spot.y))
    expect(distances).toEqual([...distances].sort((a, b) => a - b))
    expect(distances[2]).toBeLessThan(coast(3)) // on land
  })

  it('never lets islands overlap, and gathers the smallest folders on one', () => {
    const files = Array.from({ length: 30 }, (_, folder) =>
      Array.from({ length: folder + 1 }, (_, index) => file(`folder${folder}/${index}.py`)),
    ).flat()
    const { islands } = chartIslands([stop('v1', ...files)])
    expect(islands).toHaveLength(13)
    expect(islands.map((island) => island.name)).toContain('other folders')
    expect(islands.reduce((sum, island) => sum + island.spots.length, 0)).toBe(files.length)
    for (const a of islands) {
      for (const b of islands) {
        if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius)
      }
    }
  })
})

describe('lanesAt', () => {
  it('counts the imports between two islands at that stop only', () => {
    const chart = chartIslands([V1, V2])
    expect(lanesAt(chart, V1)).toEqual([])
    expect(lanesAt(chart, V2).map((lane) => [lane.from.name, lane.to.name, lane.imports])).toEqual([['shop', 'web', 1]])
  })
})

describe('changesBetween', () => {
  it('tells new, gone and moved files apart', () => {
    expect(changesBetween(V2, V3)).toEqual({
      added: ['web/new.js'],
      removed: ['shop/db.py'],
      moved: [{ from: 'shop/main.py', to: 'src/main.py' }],
    })
  })

  it('does not guess where a file went when its name is common', () => {
    const before = stop('a', file('a/index.js'), file('b/index.js'))
    const after = stop('b', file('c/index.js'))
    expect(changesBetween(before, after).moved).toEqual([])
  })
})

describe('linkCount', () => {
  it('leaves out imports of files that were not there', () => {
    expect(linkCount(V2)).toBe(2)
  })
})
