import { describe, expect, it } from 'vitest'

import { OTHER_COLOR, buildAreas, shortFolder } from './areas'
import { buildGraph } from './graph'
import type { FileRole } from './types'

const file = (path: string, role: FileRole = 'library') => ({ path, role, imports: [] })

describe('folder colours', () => {
  it('gives code folders their colours before tests, and nested folders the same one', () => {
    const areas = buildAreas(
      buildGraph([
        file('tests/a.py', 'tests'),
        file('tests/b.py', 'tests'),
        file('tests/c.py', 'tests'),
        file('app/main.py'),
        file('app/routes/loans.py'),
        file('db/models.py'),
      ]),
    )
    expect(areas.list.map((area) => area.name)).toEqual(['app', 'db', 'tests'])
    expect(areas.areaOf('app/routes/loans.py').color).toBe(areas.areaOf('app/main.py').color)
  })

  it('looks one level deeper when a single folder holds nearly everything', () => {
    const areas = buildAreas(buildGraph([file('src/lib/a.ts'), file('src/lib/b.ts'), file('src/pages/c.ts')]))
    expect(areas.list.map((area) => area.name)).toEqual(['src/lib', 'src/pages'])
  })

  it('turns grey after six folders instead of repeating a colour', () => {
    const areas = buildAreas(buildGraph('abcdefgh'.split('').map((name) => file(`${name}/x.js`))))
    const colors = areas.list.map((area) => area.color)
    expect(new Set(colors.slice(0, 6)).size).toBe(6)
    expect(colors.slice(6)).toEqual([OTHER_COLOR, OTHER_COLOR])
  })

  it('keeps the end of a long folder name', () => {
    expect(shortFolder('frontend/src/pages/repo', 12)).toBe('…/pages/repo')
    expect(shortFolder('lib', 14)).toBe('lib')
  })
})
