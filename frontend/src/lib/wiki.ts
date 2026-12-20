/** Small helpers for wikis: their state, page order and links. */
import type { Wiki, WikiPage } from './types'

// Wiki abhi likhi ja rahi hai ya nahi (queued, planning, writing). Isi se app poll karta hai aur
// progress dikhata hai.
/** Is the wiki still being written? Then the app polls it and shows progress. */
export function isWriting(wiki: Pick<Wiki, 'status'> | null | undefined): boolean {
  return wiki?.status === 'queued' || wiki?.status === 'planning' || wiki?.status === 'writing'
}

// Kitne pages poore likh gaye, woh ginta hai. "7 of 9 pages" jaisa progress aur missing pages isi
// se nikalte hain.
export function writtenPages(wiki: Wiki): number {
  return wiki.pages.filter((page) => page.status === 'ready').length
}

// URL ke slug wala page deta hai; slug na ho ya galat ho toh pehla page, taaki link toota na lage.
/** The page a URL asks for, or the first page when the slug is missing or unknown. */
export function findPage(wiki: Wiki, slug: string | undefined): WikiPage | undefined {
  return wiki.pages.find((page) => page.slug === slug) ?? wiki.pages[0]
}

// Is page se pehle aur baad wala page deta hai, neeche ke "Previous / Next" links ke liye.
/** The pages before and after this one, in reading order. */
export function neighbours(wiki: Wiki, page: WikiPage): [WikiPage | undefined, WikiPage | undefined] {
  const index = wiki.pages.indexOf(page)
  return [wiki.pages[index - 1], wiki.pages[index + 1]]
}

// Kisi page mein Mermaid diagram hai ya nahi. Ho toh diagram library pehle se load karna faydemand
// hai.
/** Does any page have a diagram? Then the diagram library is worth loading early. */
export function hasDiagrams(wiki: Wiki): boolean {
  return wiki.pages.some((page) => page.content.includes('```mermaid'))
}

// Public wiki ka URL banata hai: /owner/name ya /owner/name/slug.
/** The public address of a wiki page: /owner/name or /owner/name/slug. */
export function publicWikiPath(owner: string, name: string, slug?: string): string {
  return slug ? `/${owner}/${name}/${slug}` : `/${owner}/${name}`
}

const NAME = /^[A-Za-z0-9._-]{1,100}$/
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/

// "owner/name", "github.com/owner/name" ya poore GitHub URL se owner aur name nikaalta aur check
// karta hai. Landing page ka "wiki kholo" box isi se kaam karta hai.
/**
 * "owner/name", "github.com/owner/name" or a full GitHub URL (with or without .git,
 * a branch or a file path after it) -> {owner, name}. Anything else -> null.
 */
export function parseRepoInput(input: string): { owner: string; name: string } | null {
  let text = input.trim()
  text = text.replace(/^https?:\/\//i, '').replace(/^(www\.)?github\.com\//i, '')
  const [owner = '', rawName = ''] = text.split(/[/?#]/)
  const name = rawName.replace(/\.git$/i, '')
  return OWNER.test(owner) && NAME.test(name) ? { owner, name } : null
}

// Source link ka chhota label banata hai, jaise "index.js:12–40".
/** "lib/router/index.js" lines 12-40 -> "index.js:12–40", the label of a source link. */
export function sourceLabel(path: string, start: number, end: number): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return start === end ? `${name}:${start}` : `${name}:${start}–${end}`
}
