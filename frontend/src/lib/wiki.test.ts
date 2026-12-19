import { describe, expect, it } from 'vitest'

import { WIKI } from '../test/fixtures'
import {
  findPage,
  hasDiagrams,
  isWriting,
  neighbours,
  parseRepoInput,
  publicWikiPath,
  sourceLabel,
  writtenPages,
} from './wiki'

describe('wiki helpers', () => {
  it('knows when a wiki is still being written', () => {
    expect(isWriting({ status: 'planning' })).toBe(true)
    expect(isWriting({ status: 'writing' })).toBe(true)
    expect(isWriting({ status: 'ready' })).toBe(false)
    expect(isWriting({ status: 'failed' })).toBe(false)
    expect(isWriting(null)).toBe(false)
    expect(writtenPages(WIKI)).toBe(2)
  })

  it('finds pages and their neighbours', () => {
    expect(findPage(WIKI, 'authentication')?.title).toBe('Authentication')
    expect(findPage(WIKI, undefined)?.slug).toBe('overview')
    expect(findPage(WIKI, 'missing')?.slug).toBe('overview')
    expect(findPage({ ...WIKI, pages: [] }, undefined)).toBeUndefined()

    const [previous, next] = neighbours(WIKI, WIKI.pages[1])
    expect(previous?.slug).toBe('overview')
    expect(next?.slug).toBe('web-client')
    expect(neighbours(WIKI, WIKI.pages[0])[0]).toBeUndefined()
  })

  it('notices diagrams', () => {
    expect(hasDiagrams(WIKI)).toBe(false)
    const page = { ...WIKI.pages[0], content: 'Flow:\n\n```mermaid\nflowchart LR\n  a --> b\n```' }
    expect(hasDiagrams({ ...WIKI, pages: [page] })).toBe(true)
  })

  it('builds public addresses and source labels', () => {
    expect(publicWikiPath('octo', 'shop')).toBe('/octo/shop')
    expect(publicWikiPath('octo', 'shop', 'overview')).toBe('/octo/shop/overview')
    expect(sourceLabel('lib/router/index.js', 12, 40)).toBe('index.js:12–40')
    expect(sourceLabel('README.md', 7, 7)).toBe('README.md:7')
  })

  it('reads repositories from what people paste', () => {
    const express = { owner: 'expressjs', name: 'express' }
    expect(parseRepoInput('expressjs/express')).toEqual(express)
    expect(parseRepoInput('  https://github.com/expressjs/express  ')).toEqual(express)
    expect(parseRepoInput('github.com/expressjs/express.git')).toEqual(express)
    expect(parseRepoInput('https://www.github.com/expressjs/express/tree/master/lib')).toEqual(
      express,
    )
    expect(parseRepoInput('https://github.com/vercel/next.js?tab=readme')).toEqual({
      owner: 'vercel',
      name: 'next.js',
    })
    expect(parseRepoInput('expressjs')).toBeNull()
    expect(parseRepoInput('https://gitlab.com/a/b')).toBeNull()
    expect(parseRepoInput('-bad/name')).toBeNull()
    expect(parseRepoInput('')).toBeNull()
  })
})
