/** Sample API data shared by tests. */
import type { RepositoryDetail } from '../lib/types'

export const REPO: RepositoryDetail = {
  id: 1,
  owner: 'octo',
  name: 'shop',
  full_name: 'octo/shop',
  description: 'A demo shop',
  html_url: 'https://github.com/octo/shop',
  default_branch: 'main',
  stars: 42,
  languages: { Python: 1200 },
  commit_sha: 'c0ffee0000000000000000000000000000000000',
  status: 'ready',
  stage: null,
  error: null,
  warning: null,
  files_total: 3,
  files_indexed: 3,
  files_skipped: 0,
  chunks_total: 6,
  chunks_embedded: 6,
  created_at: '2026-12-19T10:00:00Z',
  indexed_at: '2026-12-19T10:01:00Z',
  insights: null,
  notes: '',
}

export const AUTH_FILE = {
  path: 'app/auth.py',
  language: 'python',
  line_count: 4,
  size_bytes: 120,
  content: 'import jwt\n\ndef verify_token(token):\n    return jwt.decode(token)\n',
  imports: [],
  imported_by: ['app/main.py'],
  packages: ['jwt'],
  github_url: 'https://github.com/octo/shop/blob/c0ffee0/app/auth.py',
}
