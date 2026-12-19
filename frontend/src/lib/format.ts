/** Small formatting helpers shared by pages. */

export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000)
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} d ago`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: value >= 10_000 ? 'compact' : 'standard' }).format(
    value,
  )
}

export function lineRange(start: number, end: number): string {
  return start === end ? `L${start}` : `L${start}–${end}`
}

export function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 7) : ''
}

/** "app/routes/auth.py" -> ["app/routes/", "auth.py"] for two-tone path display. */
export function splitPath(path: string): [string, string] {
  const slash = path.lastIndexOf('/')
  return slash === -1 ? ['', path] : [path.slice(0, slash + 1), path.slice(slash + 1)]
}

/** A link to GitHub at the indexed commit, pointing at a line range. */
export function githubLines(htmlUrl: string, sha: string | null, path: string, start?: number, end?: number) {
  const ref = sha ?? 'HEAD'
  const anchor = start ? (end && end !== start ? `#L${start}-L${end}` : `#L${start}`) : ''
  return `${htmlUrl}/blob/${ref}/${path.split('/').map(encodeURIComponent).join('/')}${anchor}`
}

export const LANGUAGE_LABELS: Record<string, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  json: 'JSON',
  markdown: 'Markdown',
  go: 'Go',
  java: 'Java',
  kotlin: 'Kotlin',
  scala: 'Scala',
  ruby: 'Ruby',
  rust: 'Rust',
  php: 'PHP',
  swift: 'Swift',
  csharp: 'C#',
  c: 'C',
  cpp: 'C++',
  shell: 'Shell',
  sql: 'SQL',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  vue: 'Vue',
  svelte: 'Svelte',
  yaml: 'YAML',
  toml: 'TOML',
  graphql: 'GraphQL',
  protobuf: 'Protobuf',
  dockerfile: 'Dockerfile',
  makefile: 'Makefile',
  text: 'Text',
}

export function languageLabel(language: string): string {
  return LANGUAGE_LABELS[language] ?? language
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
