# API documentation

The Gitlas API is JSON over HTTP, served by FastAPI. Every path starts with
`/api`. While the server runs, FastAPI also serves interactive docs generated
from the code at `/docs` (try requests in the browser) and the raw OpenAPI
schema at `/openapi.json`.

## Conventions

**Base URL.** `http://localhost:8000` locally, or the site's own address in
production. In development the frontend calls `/api` on its own server and
Vite forwards the request.

**Signing in.** `POST /api/auth/register`, `/api/auth/login` or
`/api/auth/oauth/{provider}` returns a `token`. Send it on every other request:

```
Authorization: Bearer <token>
```

Tokens last 14 days. A missing or expired token gives `401`. A few endpoints
are public and need no token: the health check, sign-up and sign-in, and
reading wikis (`GET /api/wikis/...`).

**Errors.** Every error has the same shape, with a message that is safe to
show to users:

```json
{ "detail": "Repository not found." }
```

Invalid input gives `422`, with `detail` listing each field that is wrong.

| Status | Meaning |
|---|---|
| 401 | Not signed in, or the session expired |
| 404 | Not found, **or owned by another user** (the API doesn't say which) |
| 409 | Conflicts with the current state (already added, still indexing, not ready) |
| 422 | Invalid input |
| 429 | Too many requests, or today's questions are used up |
| 502 | GitHub, Voyage AI or the AI model returned an error |
| 503 | A feature is off because the server has no key for it |

**Limits.** 300 requests a minute per IP (the health check doesn't count) and
10 sign-in attempts per 5 minutes per IP. Each user can add 10 repositories
and ask 50 questions a day (generating a guide counts as one question).

## Health

### `GET /api/health`

No sign-in needed. `200` when the database is reachable, `503` when it isn't.

```json
{ "status": "ok", "database": "up", "semantic_search": true, "assistant": true, "sign_in_with": ["github", "google"] }
```

`semantic_search` and `assistant` say whether the server has a Voyage AI key
and an AI model key (Gemini, Groq or Claude). `sign_in_with`
lists the providers it has an OAuth app for; the sign-in page shows a button
for each.

## Accounts

### `POST /api/auth/register`

```json
{ "email": "ada@example.com", "password": "at least 8 characters" }
```

`201` with a token and the user:

```json
{ "token": "...", "user": { "id": 1, "email": "ada@example.com", "created_at": "2026-12-19T10:00:00Z" } }
```

`409` if the email already has an account. `429` after too many attempts.

### `POST /api/auth/login`

Same body and response as register, with status `200`. `401` "Email or
password is incorrect." (the same message whether the email exists or not).

### `GET /api/auth/oauth/{provider}`

Starts sign-in with `github` or `google`:

```json
{ "url": "https://github.com/login/oauth/authorize?...", "state": "...", "verifier": "..." }
```

The browser keeps `state` and `verifier`, then opens `url`. The
provider returns to `/sign-in/{provider}?code=...&state=...` on the frontend,
which must check that `state` is the one it kept. `404` when the server has no
OAuth app for that provider.

### `POST /api/auth/oauth/{provider}`

```json
{ "code": "from the provider", "verifier": "from the start response" }
```

`200` with a token and the user, like login. The first time, it creates the
account, or joins the one made with the other provider when both have the same
email. `400` when the code has expired or the provider has no verified email;
`409` when a password account already uses that email; `429` after too many
attempts; `502` when the provider fails.

### `POST /api/auth/logout`

Ends the current session. `204`.

### `GET /api/auth/me`

The signed-in user: `{ "id", "email", "created_at" }`.

## Repositories

A repository object (`RepositoryOut`):

```json
{
  "id": 3,
  "owner": "expressjs",
  "name": "express",
  "full_name": "expressjs/express",
  "description": "Fast, unopinionated, minimalist web framework for node.",
  "html_url": "https://github.com/expressjs/express",
  "default_branch": "master",
  "stars": 69000,
  "languages": { "JavaScript": 250000 },
  "commit_sha": "43fca52d28a422c8be48fd489cbd4f2d6152bab6",
  "status": "ready",
  "stage": null,
  "error": null,
  "warning": null,
  "files_total": 216,
  "files_indexed": 176,
  "files_skipped": 40,
  "chunks_total": 726,
  "chunks_embedded": 0,
  "created_at": "2026-12-18T20:00:00Z",
  "indexed_at": "2026-12-18T20:01:00Z",
  "folders": [{ "path": "test", "files": 91, "lines": 14000 }]
}
```

`folders` lists the main folders, at most 12, the one with the most files first. It is
empty until the repository has been indexed. `status` is `queued`, `indexing`, `ready` or `failed`. While indexing,
`stage` is `fetching`, `downloading` or `processing`. `error` says why
indexing failed; `warning` says that a very large repository is, or was,
indexed in part.
`chunks_embedded` keeps growing after the repository is ready, while its
vectors are made.

### `POST /api/repositories`

```json
{ "url": "https://github.com/expressjs/express" }
```

`owner/name` and URLs with `.git`, a branch or a path also work. Returns `202`
with the new repository (status `queued`). Indexing then runs in the
background: poll `GET /api/repositories/{id}` to follow it.

Errors: `422` not a GitHub repository URL; `404` the repository doesn't exist
or is private; `409` already added, the 10-repository limit is reached, or
another repository is still indexing.

### `GET /api/repositories`

The user's repositories, newest first.

### `GET /api/repositories/{id}`

One repository, plus `insights` (facts computed while indexing: languages,
entry points, scripts, dependencies, biggest folders, skipped files) and the
user's `notes`.

### `POST /api/repositories/{id}/reindex`

Index the default branch again, at its latest commit. `202`. `409` if it is
already indexing or its wiki is being written. When the server has a model key
and `WIKI_AUTO` is on, the wiki is rewritten once indexing finishes (only if
the commit changed).

### `DELETE /api/repositories/{id}`

Deletes the repository with its files, chunks, conversations, guide, wiki and
recorded past versions. `204`.

### `PUT /api/repositories/{id}/notes`

```json
{ "notes": "Start with lib/application.js" }
```

Up to 20,000 characters. Returns the repository with its notes.

## Files

### `GET /api/repositories/{id}/files`

Every indexed file: `[{ "path", "language", "line_count", "size_bytes" }]`,
sorted by path.

### `GET /api/repositories/{id}/files/content?path=lib/router/index.js`

One file with its text and its place in the import graph:

```json
{
  "path": "lib/application.js",
  "language": "javascript",
  "line_count": 631,
  "size_bytes": 14800,
  "content": "...",
  "imports": ["lib/utils.js", "lib/view.js"],
  "imported_by": ["lib/express.js"],
  "packages": ["debug", "finalhandler"],
  "github_url": "https://github.com/expressjs/express/blob/43fca52.../lib/application.js"
}
```

`404` "File not found in this repository." The path is only compared with
stored paths; it never touches a filesystem.

### `GET /api/repositories/{id}/architecture`

The import graph summarized: `folders` (files and lines per folder),
`most_imported` files, `folder_links` (how many imports go from one folder to
another), external `packages` by use, and the number of import `edges`.

### `GET /api/repositories/{id}/graph`

The whole import graph: every Python, JavaScript, TypeScript, Java, C and C++ file, its role
(`routes`, `components`, `library`, `config`, `tests` or `examples`) and the
files it imports. The browser follows the links itself, so choosing a file on
the Map makes no further request.

```json
{
  "commit_sha": "43fca52...",
  "files": [{ "path": "lib/express.js", "role": "library", "imports": ["lib/application.js", "lib/request.js"] }]
}
```

## Pull requests

GitHub is asked each time and nothing is stored. What the changes could reach
is worked out in the browser from the import graph.

### `GET /api/repositories/{id}/pulls`

The 20 newest open pull requests:
`[{ "number", "title", "author", "draft", "created_at" }]`.

### `GET /api/repositories/{id}/pulls/{number}`

One pull request with the files it changes:

```json
{
  "number": 5918, "title": "automatic options as separate route", "author": "davidism",
  "draft": false, "created_at": "2026-02-13T00:00:00Z",
  "state": "open", "html_url": "https://github.com/pallets/flask/pull/5918",
  "changed_files": 9, "additions": 120, "deletions": 80,
  "files": [{ "path": "src/flask/app.py", "previous_path": null, "status": "modified", "additions": 40, "deletions": 25 }]
}
```

The values above show the shape only. `state` is `open`, `closed` or `merged`.
`files` holds the first 300 files; `changed_files` is GitHub's own count. `404`
if the repository has no pull request with that number. The browser sends only
the number, so this can't be used to read another repository.

## First issues

### `GET /api/repositories/{id}/first-issues`

Up to 30 open, unassigned issues for newcomers, each with the files it is
probably about:

```json
{
  "for_beginners": true,
  "issues": [
    { "number": 12, "title": "CLI ignores --debug", "author": "someone",
      "html_url": "https://github.com/owner/name/issues/12", "labels": ["good first issue"],
      "comments": 2, "created_at": "2026-12-01T00:00:00Z",
      "files": [{ "path": "src/flask/cli.py", "reason": "the title says cli" }] }
  ]
}
```

The values above show the shape only. `files` holds at most three guesses, best
first, and is empty when nothing in the issue points to a file. They are guesses:
[EVALUATION.md](EVALUATION.md#guessing-the-files-of-an-issue) says how often they
are right. When no issue is marked for beginners, issues that ask for help are
returned instead and `for_beginners` is `false`.

## Time travel

The import graph at up to seven moments of a repository's past: releases, or
dates when it has fewer than four releases. They are recorded once, on request.

### `GET /api/repositories/{id}/timeline`

```json
{
  "running": true,
  "moments": [
    { "id": 41, "label": "0.12.3", "date": "2018-04-26T00:00:00Z", "status": "ready" },
    { "id": 42, "label": "1.1.1", "date": "2019-07-08T00:00:00Z", "status": "waiting" }
  ]
}
```

Oldest first. `status` is `waiting`, `ready` or `failed`. `moments` is empty
before the first recording. Poll it while `running` is true.

### `POST /api/repositories/{id}/timeline`

Pick the moments and record them in the background. `202` with the same object as
above. Moments that are already recorded are kept, so calling it again fills in
only what is missing or failed. `409` if the repository isn't ready. While a
recording runs, another call starts nothing.

### `GET /api/repositories/{id}/timeline/{moment_id}`

The files at that moment, in the shape of `files` in the graph above. `404` until
the moment is `ready`. A finished moment never changes.

## Search

### `GET /api/repositories/{id}/search?q=redirect&mode=hybrid&limit=20`

| Parameter | Default | Notes |
|---|---|---|
| `q` | required | 1 to 300 characters |
| `mode` | `hybrid` | `keyword`, `semantic` or `hybrid` |
| `limit` | `20` | 1 to 50 |

```json
{
  "query": "redirect",
  "mode": "keyword",
  "notice": "Semantic search is off on this server, so these are keyword results.",
  "took_ms": 41,
  "results": [
    {
      "chunk_id": 1803,
      "path": "lib/response.js",
      "language": "javascript",
      "symbol": "res.redirect",
      "kind": "declaration",
      "start_line": 801,
      "end_line": 840,
      "score": 21.0,
      "match_lines": [801, 812],
      "snippet_start_line": 801,
      "snippet": "res.redirect = function redirect(url) { ..."
    }
  ],
  "files": [{ "path": "test/res.redirect.js", "language": "javascript", "line_count": 400 }]
}
```

`mode` in the response is the strategy that actually ran. When semantic search
can't run, keyword results come back with a `notice` explaining why.
`match_lines` are the lines that contain a query word. `files` are files whose
names match the query.

## Assistant

A message object (`MessageOut`):

```json
{
  "id": 12,
  "role": "assistant",
  "content": "`res.redirect` sets the Location header and ... [S1]\n\nAssumption: ...",
  "citations": [
    { "id": "S1", "path": "lib/response.js", "start_line": 801, "end_line": 840, "symbol": "res.redirect" }
  ],
  "evidence": "sufficient",
  "retrieval": { "mode": "hybrid", "notice": null, "retrieval_ms": 38, "sources": [ ... ] },
  "model": "claude-opus-5-5",
  "input_tokens": 9120,
  "output_tokens": 412,
  "latency_ms": 8400,
  "created_at": "2026-12-19T10:05:00Z"
}
```

Each `[S1]` in `content` matches a citation `id`. `evidence` is
`sufficient`, `partial` or `insufficient`. `retrieval.sources` lists every
chunk given to the model, cited or not. User messages have only `id`,
`role`, `content` and `created_at` filled in.

Every endpoint that asks the AI model returns `503` when the server has no
model key, `409` when the repository isn't ready and `429` when today's
questions are used up. When every model is busy, a question is answered with
the matching code (`model` and `evidence` are `null`, and it isn't counted);
the guide, which can't be written without a model, returns `502`.

### `POST /api/conversations`

```json
{ "repository_id": 3, "question": "How does routing work?" }
```

`201`. With a question, the response holds the new conversation, the question
and the answer: `{ "conversation", "question", "answer" }`. Without one, it
is an empty conversation with `messages: []`.

### `POST /api/conversations/{id}/messages`

```json
{ "question": "Where is it called from?" }
```

A follow-up. The last few messages are sent along, so "it" makes sense.
Returns `{ "conversation", "question", "answer" }`.

### `GET /api/conversations?repository_id=3`

The user's conversations, most recently updated first: `[{ "id",
"repository_id", "title", "created_at", "updated_at" }]`. `repository_id` is
optional.

### `GET /api/conversations/{id}`

One conversation with all its `messages`, oldest first.

### `DELETE /api/conversations/{id}`

`204`.

## Guide and usage

### `GET /api/repositories/{id}/guide`

The saved guide: a cited overview of the repository, with the same answer
fields as a message, plus `commit_sha` and `outdated` (true when the
repository was re-indexed at a newer commit). `404` if none was written yet.

### `POST /api/repositories/{id}/guide`

Writes (or rewrites) the guide. Counts as one question. `409` if the guide is
already up to date for this commit and was written today.

### `GET /api/repositories/{id}/suggestions`

Up to four starter questions built from the repository's own structure
(entry points, manifests, largest files), for example
`["How is this project organized, and what does each main folder do?", "What happens when index.js runs?"]`.

### `GET /api/usage`

```json
{
  "questions_today": 3,
  "questions_per_day": 50,
  "questions_left": 47,
  "repositories": 1,
  "repositories_max": 10,
  "max_repo_files": 5000,
  "max_repo_bytes": 30000000
}
```

The question count resets at midnight UTC. A repository over `max_repo_files`
or `max_repo_bytes` is indexed in part.

## Wiki

A wiki is a set of linked pages that explain a repository, written by the AI
model from the indexed code. Every page cites `file:lines` like an answer.
When the server has a model key and `WIKI_AUTO` is on (the default), it is
written right after indexing; otherwise ask for it with `POST`.

### `GET /api/repositories/{id}/wiki`

The repository's wiki in any state, for its owner. `404` if none was started.

```json
{
  "repository": { "owner": "expressjs", "name": "express", "full_name": "expressjs/express",
                  "description": "Fast, unopinionated, minimalist web framework for node.",
                  "html_url": "https://github.com/expressjs/express", "default_branch": "master", "stars": 1234 },
  "commit_sha": "43fca52...", "shared": false, "status": "ready", "error": null, "model": "gemini-3.8-flash",
  "input_tokens": 12345, "output_tokens": 6789,
  "created_at": "...", "updated_at": "...", "finished_at": "...", "outdated": false,
  "pages": [
    { "slug": "overview", "number": "1", "depth": 0, "title": "Overview",
      "summary": "What Express is and how a request flows through it.",
      "files": ["Readme.md", "lib/express.js"], "status": "ready",
      "content": "Express wraps Node's HTTP server... [S1]",
      "citations": [{ "id": "S1", "path": "lib/express.js", "start_line": 1, "end_line": 40, "symbol": null }] }
  ]
}
```

The values above show the shape only. `status` is `queued`, `planning`,
`writing`, `ready` or `failed` (see `error`). While it is being written, pages
appear with `status: "pending"` and fill in one by one; poll this endpoint to
follow along. A page the model couldn't write after a retry has
`status: "failed"`, and `error` on the ready wiki says why. `outdated` is true
when the repository was re-indexed at a newer commit.

### `POST /api/repositories/{id}/wiki`

Start writing the wiki in the background. `202` with the wiki in `queued`
state. `503` without a model key, `409` if the repository isn't ready, the wiki
is already being written, or it already describes the indexed commit with
every page written. If pages are missing at the same commit, the outline and the
finished pages are kept and only the missing pages are written.

### `PUT /api/repositories/{id}/wiki/sharing`

Share the wiki or make it private again: `{ "shared": true }`. Returns the wiki.
Every wiki starts private. `404` if the repository isn't yours or has no wiki.

### `GET /api/wikis/{owner}/{name}`

**Public.** The newest shared wiki for a GitHub repository, or the one being
written if none is ready yet, in the same shape as above. Names match in any
case. `404` if there is none or it is private (the answer is the same, so it
doesn't reveal which repositories people added), `422` if the names aren't valid GitHub names.

The response carries an `ETag`: send it back in `If-None-Match` to get an empty
`304` when nothing changed. `Cache-Control: private, no-cache` makes browsers ask
every time, so a wiki made private stops opening at once. Like every response over 1 KB, it is gzip-compressed
when the client accepts it.

### `GET /api/wikis`

**Public.** The example wikis shown on the landing page, those that are
ready and shared. What other people add is never listed. The examples are `EXAMPLES` in
`app/routes/wiki.py`:

```json
[{ "owner": "expressjs", "name": "express", "full_name": "expressjs/express",
   "description": "...", "stars": 1234, "pages": 11, "finished_at": "..." }]
```

## MCP server

For AI apps, not for the website. MCP (Model Context Protocol) is JSON-RPC over HTTP;
an app's own MCP client takes care of it.

### `GET /api/mcp-key`

Whether the signed-in user has a key, and when an app last used it. Both are `null`
without a key. The key itself is never sent again.

```json
{ "created_at": "2026-12-28T10:00:00Z", "used_at": null }
```

### `POST /api/mcp-key`

Make a key: `201` with `{ "key": "gitlas_..." }`. It replaces the previous key, which
stops working at once.

### `DELETE /api/mcp-key`

Remove the key and disconnect every app that uses it. `204`.

### `POST /api/mcp`

The MCP endpoint. Send the key as `Authorization: Bearer gitlas_...`; a session token
doesn't work here. `401` without a valid key, `403` when a browser page on another
website calls it. It keeps no sessions and answers with plain JSON.

| Tool | Arguments | Gives |
|---|---|---|
| `list_repositories` | none | The user's repositories, with status and commit |
| `repository_overview` | `repository` | Languages, folders, entry points, most imported files, packages |
| `list_files` | `repository`, `folder?` | Paths, up to 300 |
| `search_code` | `repository`, `query`, `limit?` | Keyword matches with paths, lines and excerpts (8, at most 20) |
| `read_file` | `repository`, `path`, `start_line?`, `end_line?` | Numbered lines, up to 400 at a time |
| `change_impact` | `repository`, `path` | The files that import it, directly or through others, and the tests among them |
| `read_wiki` | `repository`, `page?` | The list of pages, or one page with its sources |

`repository` is `"owner/name"`. A mistake, such as an unknown path, comes back as a tool
error that says what to try instead, so the app can correct itself.
