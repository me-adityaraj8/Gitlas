/** Tiny client-side matching for the command palette and the file filter. */

function words(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean)
}

/** True when every word of the query appears somewhere in the text. */
export function matchesQuery(text: string, query: string): boolean {
  const haystack = text.toLowerCase()
  return words(query).every((word) => haystack.includes(word))
}

/** Paths that match the query, best first: file-name matches beat folder matches. */
export function rankPaths<T extends { path: string }>(items: T[], query: string): T[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const score = (path: string) => {
    const lower = path.toLowerCase()
    const name = lower.slice(lower.lastIndexOf('/') + 1)
    if (name === needle) return 0
    if (name.startsWith(needle)) return 1
    if (name.includes(needle)) return 2
    return 3
  }
  return items
    .filter((item) => matchesQuery(item.path, query))
    .sort((a, b) => score(a.path) - score(b.path) || a.path.length - b.path.length)
}
