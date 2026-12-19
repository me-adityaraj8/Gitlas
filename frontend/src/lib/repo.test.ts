import { describe, expect, it } from 'vitest'

import { REPO } from '../test/fixtures'
import { safeNextPath } from './auth'
import { indexingProgress, stageLabel } from './repo'

describe('indexing progress', () => {
  it('moves through the stages', () => {
    const at = (changes: Partial<typeof REPO>) => indexingProgress({ ...REPO, ...changes })
    expect(at({ status: 'indexing', stage: 'fetching' })).toBeCloseTo(0.04)
    expect(at({ status: 'indexing', stage: 'processing', files_total: 10, files_indexed: 5 })).toBeCloseTo(0.45)
    expect(at({ status: 'indexing', stage: 'embedding', chunks_total: 10, chunks_embedded: 10 })).toBeCloseTo(1)
    expect(at({ status: 'ready', stage: null })).toBe(1)
  })

  it('names the current stage', () => {
    expect(stageLabel({ ...REPO, status: 'queued', stage: null })).toBe('Waiting to start')
    expect(stageLabel({ ...REPO, status: 'indexing', stage: 'downloading' })).toBe('Downloading a snapshot')
  })
})

describe('safeNextPath', () => {
  it('only follows links that stay on this site', () => {
    expect(safeNextPath('/repos/3/files')).toBe('/repos/3/files')
    expect(safeNextPath('//evil.example')).toBe('/repos')
    expect(safeNextPath('https://evil.example')).toBe('/repos')
    expect(safeNextPath(null)).toBe('/repos')
  })
})
