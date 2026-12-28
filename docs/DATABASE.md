# Database

PostgreSQL 17 with the [pgvector](https://github.com/pgvector/pgvector)
extension, which adds a `vector` column type and distance operators. Tables
are defined in `backend/app/models.py` and created by Alembic migrations in
`backend/alembic/versions/`.

```mermaid
erDiagram
    users ||--o{ auth_sessions : "signs in with"
    users ||--o{ repositories : adds
    users ||--o{ conversations : has
    repositories ||--o{ files : contains
    repositories ||--o{ chunks : "is split into"
    files ||--o{ chunks : "is split into"
    repositories ||--o{ conversations : "is asked about in"
    conversations ||--o{ messages : contains
    repositories ||--o| repo_guides : "has a guide"
    repositories ||--o| wikis : "has a wiki"
    wikis ||--o{ wiki_pages : contains
    repositories ||--o{ snapshots : "looked like, in the past"
```

Every foreign key uses `ON DELETE CASCADE`. Deleting a user deletes their
repositories; deleting a repository deletes its files, chunks, guide, wiki,
snapshots and conversations.

## Tables

### users

| Column | Type | Notes |
|---|---|---|
| `id` | integer | Primary key |
| `email` | varchar(254) | Unique, stored lowercased |
| `password_hash` | varchar(255) | Argon2 hash; the password itself is never stored. Null for accounts that sign in with GitHub or Google |
| `github_id` | bigint | Unique, null until the user signs in with GitHub. Their GitHub account id, which stays the same when a username or email changes |
| `google_id` | varchar(255) | The same for Google, whose ids are text |
| `mcp_key_hash` | varchar(64) | Unique. SHA-256 of the key AI apps connect with, null until the user makes one |
| `mcp_key_created_at`, `mcp_key_used_at` | timestamptz | When the key was made, and when an app last used it (written at most once a minute) |
| `created_at` | timestamptz | |

### auth_sessions

One row per signed-in browser.

| Column | Type | Notes |
|---|---|---|
| `id` | integer | Primary key |
| `user_id` | integer | → `users.id`, indexed |
| `token_hash` | varchar(64) | Unique. SHA-256 of the token; the token itself is only ever in the browser |
| `created_at`, `expires_at` | timestamptz | Sessions last 14 days |

### repositories

A repository that a user added. The same GitHub repository added by two users
is two rows, so their data stays separate.

| Column | Type | Notes |
|---|---|---|
| `id` | integer | Primary key |
| `user_id` | integer | → `users.id`, indexed |
| `owner`, `name` | varchar(100) | Unique together per user (no duplicates) |
| `description`, `html_url`, `default_branch`, `stars` | | From GitHub |
| `languages` | jsonb | Language → bytes, from GitHub |
| `commit_sha` | varchar(40) | The exact commit that was indexed |
| `status` | varchar(20) | `queued`, `indexing`, `ready` or `failed` |
| `stage` | varchar(30) | While indexing: `fetching`, `downloading` or `processing` |
| `error` | text | Why indexing failed, safe to show |
| `warning` | text | Problems that didn't stop indexing |
| `files_total`, `files_indexed`, `files_skipped` | integer | Progress counters |
| `chunks_total`, `chunks_embedded` | integer | Progress counters |
| `insights` | jsonb | Facts computed while indexing (languages, entry points, scripts, ...) and details from GitHub (contributors, license, ...) |
| `notes` | text | The user's own notes |
| `created_at`, `updated_at`, `indexed_at` | timestamptz | |

### files

One row per indexed file, with its full text. Storing the text lets the file
explorer and citations work without calling GitHub again.

| Column | Type | Notes |
|---|---|---|
| `id` | integer | Primary key |
| `repository_id` | integer | → `repositories.id` |
| `path` | varchar(1000) | Unique per repository |
| `language` | varchar(30) | |
| `size_bytes`, `line_count` | integer | |
| `content` | text | With likely secrets replaced by `[REDACTED]` |
| `imports` | jsonb | Paths of files in this repository that this file imports |
| `packages` | jsonb | External packages this file uses |

### chunks

The unit of search and of citation.

| Column | Type | Notes |
|---|---|---|
| `id` | integer | Primary key |
| `repository_id` | integer | → `repositories.id`, indexed. Copied here so search needs no join |
| `file_id` | integer | → `files.id`, indexed |
| `path`, `language` | | Copied from the file, for the same reason |
| `symbol` | varchar(300) | Function, class or heading, when known |
| `kind` | varchar(20) | `function` (methods too, as `Class.method`), `class`, `declaration`, `section`, `module` (code between declarations), `file` or `code` (a window of lines) |
| `start_line`, `end_line` | integer | 1-based, inclusive |
| `content` | text | The chunk's text |
| `embedding` | vector(1024) | From Voyage AI. Empty when semantic search is off |

### conversations and messages

| conversations | Notes |
|---|---|
| `id`, `user_id`, `repository_id` | `user_id` indexed |
| `title` | The first question, shortened |
| `created_at`, `updated_at` | |

| messages | Notes |
|---|---|
| `id`, `conversation_id` | |
| `role` | `user` or `assistant` |
| `content` | The question, or the answer in Markdown with `[S#]` markers |
| `citations` | jsonb: `[{"id": "S1", "path": ..., "start_line": ..., "end_line": ..., "symbol": ...}]` |
| `evidence` | `sufficient`, `partial` or `insufficient` |
| `retrieval` | jsonb: the search strategy, any notice, search time, and every source given to the model |
| `model`, `input_tokens`, `output_tokens`, `latency_ms` | What the answer cost and how long it took |

### repo_guides

The generated guide for a repository, one per repository: same answer columns
as `messages`, plus the `commit_sha` it was written for. A newer
`repositories.commit_sha` means the guide is outdated.

### wikis and wiki_pages

A repository's wiki, one per repository, written in the background.

| Column | Meaning |
|---|---|
| `wikis.commit_sha` | The indexed commit the wiki describes |
| `wikis.shared` | Whether anyone with the link can read it. False until the owner shares it |
| `wikis.status` | `queued`, `planning`, `writing`, `ready` or `failed` (with `error`) |
| `wikis.model`, `input_tokens`, `output_tokens` | Which model wrote it and the tokens it used in total |
| `wikis.created_at`, `finished_at` | When writing started and ended |
| `wiki_pages.position`, `number`, `depth` | Order in the outline; `number` is "1", "2", "2.1"... and `depth` 1 pages belong to the depth 0 page above them |
| `wiki_pages.slug`, `title`, `summary` | The page's URL name, title and what it should explain |
| `wiki_pages.files` | The files that matter most for the page (JSONB list of paths) |
| `wiki_pages.status` | `pending`, `ready` or `failed` |
| `wiki_pages.content`, `citations` | Markdown with `[S#]` markers, and what each marker points at |

`(wiki_id, slug)` is unique, so a slug names one page of a wiki.

### snapshots

The import graph at one moment of a repository's past, for the Time travel page.

| Column | Meaning |
|---|---|
| `label` | What the slider shows: a release like `v2.1.0`, or a date like `4 Mar 2024` |
| `ref` | The tag or commit that was read |
| `date` | When the release was published, or the date itself |
| `status` | `waiting`, `ready` or `failed` |
| `imports` | Every code file with the files it imports, as one JSONB object: `{"src/flask/app.py": ["src/flask/ctx.py"]}` |
| `created_at` | When recording was asked for. A row that waits too long after this was cut off |

`(repository_id, label)` is unique. The graph is one value, not a row per file,
because it is always read whole and never changes. Postgres compresses it: a version of
Flask takes 1.3 to 2 KB, and the largest one measured (HKUDS/Vibe-Trading, 120 KB) is still
small.

## Queries worth knowing

Semantic search, as SQLAlchemy writes it (`<=>` is pgvector's cosine distance):

```sql
SELECT chunks.*, chunks.embedding <=> :query_vector AS distance
FROM chunks
WHERE chunks.repository_id = :repo_id AND chunks.embedding IS NOT NULL
ORDER BY distance
LIMIT 40;
```

Keyword candidates (each query word is checked against content, symbol and path):

```sql
SELECT * FROM chunks
WHERE repository_id = :repo_id
  AND (content ILIKE '%router%' OR symbol ILIKE '%router%' OR path ILIKE '%router%' OR ...)
LIMIT 400;
```

## Migrations

```bash
cd backend
uv run alembic upgrade head                               # apply all migrations
uv run alembic revision --autogenerate -m "add a column"  # after changing models.py
uv run alembic downgrade -1                               # undo the last one
```

Two migrations cancel out: `add_plans_and_usage` and `drop_plans_and_usage`
([DECISIONS.md](DECISIONS.md), 22). Both stay, because deployed databases have
run them.

Always read an autogenerated migration before applying it. The first
migration also runs `CREATE EXTENSION IF NOT EXISTS vector`.

Tests use a separate database, `gitlas_test`, created on first run. It is
migrated once per test session and emptied before every test.
