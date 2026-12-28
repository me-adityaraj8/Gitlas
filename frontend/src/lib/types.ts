/** Shapes of the JSON the API returns. They mirror backend/app/schemas.py. */

export type Health = {
  status: 'ok' | 'degraded'
  database: 'up' | 'down'
  semantic_search: boolean
  sign_in_with: ('github' | 'google')[]
  assistant: boolean
}

export type User = {
  id: number
  email: string
  created_at: string
}

export type AuthResponse = {
  token: string
  user: User
}

export type RepoStatus = 'queued' | 'indexing' | 'ready' | 'failed'

export type Repository = {
  id: number
  owner: string
  name: string
  full_name: string
  description: string | null
  html_url: string
  default_branch: string
  stars: number
  languages: Record<string, number>
  commit_sha: string | null
  status: RepoStatus
  stage: 'fetching' | 'downloading' | 'processing' | null
  error: string | null
  warning: string | null
  files_total: number
  files_indexed: number
  files_skipped: number
  chunks_total: number
  chunks_embedded: number
  created_at: string
  indexed_at: string | null
  /** Its main folders, most files first, at most 12. Empty until it has been indexed. */
  folders: Folder[]
}

export type Folder = { path: string; files: number; lines: number }

export type Manifest = {
  path: string
  kind: 'npm' | 'python' | 'pip'
  name: string | null
  description: string | null
  scripts: Record<string, string>
  dependencies: string[]
  dev_dependencies: string[]
}

export type Insights = {
  totals: { files_in_repository: number; files_indexed: number; lines_indexed: number }
  languages: { language: string; files: number; lines: number }[]
  folders: Folder[]
  entry_points: { path: string; reason: string }[]
  manifests: Manifest[]
  signals: {
    test_files: number
    ci: string[]
    docker: boolean
    readme: string | null
    license: string | null
  }
  largest_files: { path: string; lines: number }[]
  skipped: Record<string, number>
}

export type RepositoryDetail = Repository & {
  insights: Insights | null
  notes: string
}

export type RepoFile = {
  path: string
  language: string
  line_count: number
  size_bytes: number
}

export type FileContent = RepoFile & {
  content: string
  imports: string[]
  imported_by: string[]
  packages: string[]
  github_url: string
}

export type Architecture = {
  folders: Folder[]
  most_imported: { path: string; imported_by: number }[]
  folder_links: { source: string; target: string; imports: number }[]
  packages: { name: string; files: number }[]
  edges: number
}

export type SearchMode = 'hybrid' | 'keyword' | 'semantic'

export type SearchResult = {
  chunk_id: number
  path: string
  language: string
  symbol: string | null
  kind: string
  start_line: number
  end_line: number
  score: number
  match_lines: number[]
  snippet_start_line: number
  snippet: string
}

export type SearchResponse = {
  query: string
  mode: SearchMode
  notice: string | null
  took_ms: number
  results: SearchResult[]
  files: { path: string; language: string; line_count: number }[]
}

export type Citation = {
  id: string
  path: string
  start_line: number
  end_line: number
  symbol?: string | null
}

export type Evidence = 'sufficient' | 'partial' | 'insufficient'

export type Message = {
  id: number
  role: 'user' | 'assistant'
  content: string
  citations: Citation[]
  evidence: Evidence | null
  retrieval: {
    mode: string
    notice: string | null
    retrieval_ms: number
    sources: (Citation & { score: number })[]
  } | null
  model: string | null
  input_tokens: number | null
  output_tokens: number | null
  latency_ms: number | null
  created_at: string
}

export type ConversationSummary = {
  id: number
  repository_id: number
  title: string
  created_at: string
  updated_at: string
}

export type Conversation = ConversationSummary & { messages: Message[] }

export type Exchange = {
  conversation: ConversationSummary
  question: Message
  answer: Message
}

export type Guide = {
  repository_id: number
  commit_sha: string
  content: string
  citations: Citation[]
  evidence: Evidence | null
  model: string | null
  input_tokens: number | null
  output_tokens: number | null
  latency_ms: number | null
  created_at: string
  outdated: boolean
}

export type Usage = {
  questions_today: number
  questions_per_day: number
  questions_left: number
  repositories: number
  repositories_max: number
  max_repo_files: number
  max_repo_bytes: number
}

export type WikiStatus = 'queued' | 'planning' | 'writing' | 'ready' | 'failed'

export type WikiPage = {
  slug: string
  number: string // "1", "2", "2.1", ...
  depth: number // 0 = a section, 1 = a page inside it
  title: string
  summary: string
  files: string[]
  status: 'pending' | 'ready' | 'failed'
  content: string
  citations: Citation[]
}

export type WikiRepository = {
  owner: string
  name: string
  full_name: string
  description: string | null
  html_url: string
  default_branch: string
  stars: number
}

export type Wiki = {
  repository: WikiRepository
  commit_sha: string
  /** Anyone with the link can read it. */
  shared: boolean
  status: WikiStatus
  error: string | null
  model: string | null
  input_tokens: number
  output_tokens: number
  created_at: string
  updated_at: string
  finished_at: string | null
  outdated: boolean
  pages: WikiPage[]
}

export type WikiSummary = {
  owner: string
  name: string
  full_name: string
  description: string | null
  stars: number
  pages: number
  finished_at: string | null
}

export type FileRole = 'routes' | 'components' | 'library' | 'config' | 'tests' | 'examples'

export type GraphFile = { path: string; role: FileRole; imports: string[] }

export type Graph = { commit_sha: string | null; files: GraphFile[] }

export type PullSummary = {
  number: number
  title: string
  author: string
  draft: boolean
  created_at: string
}

export type PullFile = {
  path: string
  previous_path: string | null
  /** GitHub's word: added, removed, modified, renamed, copied, changed or unchanged. */
  status: string
  additions: number
  deletions: number
}

export type PullRequest = PullSummary & {
  state: 'open' | 'closed' | 'merged'
  html_url: string
  /** As GitHub counts them; `files` holds the first 300. */
  changed_files: number
  additions: number
  deletions: number
  files: PullFile[]
}

export type FirstIssue = {
  number: number
  title: string
  author: string
  html_url: string
  labels: string[]
  comments: number
  created_at: string
  /** The files it is probably about, best guess first, and what each guess rests on. */
  files: { path: string; reason: string }[]
}

/** `for_beginners` is false when no issue is marked for them, so these only ask for help. */
export type FirstIssues = { for_beginners: boolean; issues: FirstIssue[] }

/** One stop of the Time travel slider: a release, or a date when there are too few releases. */
export type Moment = {
  id: number
  label: string
  date: string
  status: 'waiting' | 'ready' | 'failed'
}

export type Timeline = { running: boolean; moments: Moment[] }

/** The key AI apps connect with. The key itself is only sent once, when it is made. */
export type McpKeyStatus = { created_at: string | null; used_at: string | null }
