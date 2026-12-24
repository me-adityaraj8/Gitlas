/** Small formatting helpers shared by pages. */

// Date ko "just now", "5 min ago", "2 d ago" jaisa dikhata hai. Indexing aur wiki ka time isi se
// padhne mein aasaan hota hai.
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

// Number ko locale ke hisaab se format karta hai, aur 10,000 se bade ko chhota (70K) kar deta hai,
// jaise stars.
export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: value >= 10_000 ? 'compact' : 'standard' }).format(
    value,
  )
}

// Line range ko "L10" ya "L10–20" jaisa likhta hai, citations aur search results ke liye.
export function lineRange(start: number, end: number): string {
  return start === end ? `L${start}` : `L${start}–${end}`
}

// Commit SHA ke pehle 7 characters deta hai, jaise GitHub dikhata hai.
export function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 7) : ''
}

// Path ko folder aur file naam mein todta hai, taaki UI folder ko halka aur file naam ko gehra
// dikha sake.
/** "app/routes/auth.py" -> ["app/routes/", "auth.py"] for two-tone path display. */
export function splitPath(path: string): [string, string] {
  const slash = path.lastIndexOf('/')
  return slash === -1 ? ['', path] : [path.slice(0, slash + 1), path.slice(slash + 1)]
}

// GitHub ka link banata hai jo indexed commit pe us file ki un lines pe khulta hai. Citation se
// seedha GitHub pe asli code dekh sakte ho.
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

// "typescript" jaise naam ko "TypeScript" jaise label mein badalta hai, UI ke liye.
export function languageLabel(language: string): string {
  return LANGUAGE_LABELS[language] ?? language
}

// Bytes ko B, KB ya MB mein dikhata hai.
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Roz ke sawaal kab wapas milenge, user ke apne time mein. Server UTC ke hisaab se ginta hai,
// isliye India mein din 5:30 baje badalta hai; "midnight UTC" padh ke hisaab na lagana pade.
export function dailyResetTime(now = new Date()): string {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  return new Date(midnight).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
}
