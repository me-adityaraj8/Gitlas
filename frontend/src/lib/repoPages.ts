/** The pages inside a repository, shown in its side rail and in the command palette. */
import {
  BookOpenText,
  FolderTree,
  GitPullRequest,
  History,
  Hourglass,
  LifeBuoy,
  LayoutDashboard,
  MessageSquareText,
  Network,
  NotebookPen,
  Search,
  Waypoints,
} from 'lucide-react'

export const REPO_PAGES = [
  { path: '', label: 'Overview', icon: LayoutDashboard },
  { path: 'wiki', label: 'Wiki', icon: BookOpenText },
  { path: 'files', label: 'Files', icon: FolderTree },
  { path: 'map', label: 'Map', icon: Waypoints },
  { path: 'time-travel', label: 'Time travel', icon: Hourglass },
  { path: 'pulls', label: 'Pull requests', icon: GitPullRequest },
  { path: 'first-issues', label: 'First issues', icon: LifeBuoy },
  { path: 'search', label: 'Search', icon: Search },
  { path: 'ask', label: 'Ask', icon: MessageSquareText },
  { path: 'architecture', label: 'Architecture', icon: Network },
  { path: 'notes', label: 'Notes', icon: NotebookPen },
  { path: 'history', label: 'History', icon: History },
] as const

// Repo ke kisi page ka URL banata hai, jaise /repos/3/files. Saare links ek hi jagah se bante hain.
export function repoPath(repoId: number, page = ''): string {
  return page ? `/repos/${repoId}/${page}` : `/repos/${repoId}`
}

// File explorer mein file kholne ka link banata hai, chahe toh lines highlight karne ke saath
// (?lines=12-20). Citations aur search results isi se file pe le jaate hain.
/** Link to a file in the explorer, optionally with a highlighted line range. */
export function fileLink(repoId: number, path: string, start?: number, end?: number): string {
  const params = new URLSearchParams({ path })
  if (start) params.set('lines', end && end !== start ? `${start}-${end}` : String(start))
  return `${repoPath(repoId, 'files')}?${params}`
}

// URL ke "12-20" ya "7" ko {start, end} mein badalta hai; galat value ho toh null, taaki galat URL
// se page na toote.
/** "12-20" -> {start: 12, end: 20}; "7" -> {start: 7, end: 7}; anything else -> null. */
export function parseLines(value: string | null): { start: number; end: number } | null {
  const match = /^(\d+)(?:-(\d+))?$/.exec(value ?? '')
  if (!match) return null
  const start = Number(match[1])
  const end = Number(match[2] ?? match[1])
  return start > 0 && end >= start ? { start, end } : null
}
