/**
 * Answers mark their sources as [S1], [S2]... The server keeps only markers
 * that point at real sources and sends a citation list mapping each id to a
 * file and line range. Here we turn the markers into links Markdown can render.
 */
import type { Citation } from './types'

const MARKER = /\[(S\d+)\]/g

// Jawab ke "[S1]" ko "[S1](cite:S1)" link mein badalta hai, taaki Markdown use clickable chip bana
// sake. Code blocks ke andar kuch nahi badalta.
/** "[S1]" -> "[S1](cite:S1)", leaving code spans and fenced code blocks untouched. */
export function linkCitations(markdown: string): string {
  return markdown
    .split(/(```[\s\S]*?```|`[^`\n]*`)/) // odd indexes are code
    .map((part, index) => (index % 2 === 1 ? part : part.replace(MARKER, '[$1](cite:$1)')))
    .join('')
}

// Jawab mein cite hui alag-alag files, us order mein jisme pehli baar aayi. "Sources" list isi se
// banti hai.
/** The distinct files an answer cites, in the order they first appear. */
export function citedFiles(citations: Citation[]): { path: string; citation: Citation }[] {
  const seen = new Map<string, Citation>()
  for (const citation of citations) {
    if (!seen.has(citation.path)) seen.set(citation.path, citation)
  }
  return [...seen].map(([path, citation]) => ({ path, citation }))
}

// "S3" se "3" banata hai, jo citation chip pe dikhta hai.
/** "S3" -> 3, used as the visible label of a citation chip. */
export function citationNumber(id: string): string {
  return id.replace(/^S/, '')
}
