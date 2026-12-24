# Gitlas

An atlas for Git.

Gitlas indexes a public GitHub repository and helps you understand it. Browse
its files, search the code by name or by meaning, and ask questions that are
answered from the source itself. Every answer cites the files and lines it
relied on, and says plainly when the code doesn't settle the question.

**Try it at [gitlas.com](https://gitlas.com).**

![The Gitlas landing page: Flask drawn as a relief map, where each file is a hill and its imports are routes](docs/images/landing.jpg)

## What you can do

- **Index a repository** at an exact commit and follow the progress live.
  Dependencies, build output, lock files and credential files are skipped;
  likely secrets are redacted.
- **Browse files** with syntax highlighting, line links, and what each file
  imports and is imported by.
- **Map its dependencies.** Pick a file to see what it imports and what imports
  it, then switch to Impact: every file a change could reach, directly or
  further down the chain, with the tests worth rerunning. Each main folder has
  its own colour. Drag and close folders, show one category, fill the screen,
  or ask about the file beside the map.
- **See the architecture** as a flowchart drawn from real imports: what sits on
  top, what everything leans on, and which files connect the folders.
- **Search** by keyword, by meaning (semantic), or both at once (hybrid).
- **Ask questions.** Answers are written from retrieved code, cite
  `file:lines` you can open with one click, keep inferences labelled as
  assumptions, and end with how well the code supports them.
- **Read its wiki.** Once a repository is indexed, Gitlas writes a wiki: up
  to 12 linked pages that explain it, each citing `file:lines`, with diagrams
  where they help. Anyone can read it at `/owner/name`, the same path as on
  GitHub, or paste a GitHub link on the landing page. Moving between pages
  needs no request to the server.
- **Start fast** with a generated guide to the repository, starter questions,
  and private notes.
- **Jump anywhere** with the command palette (`⌘K` or `Ctrl K`).

| File explorer | Code search |
|---|---|
| ![File explorer with lines 150 to 170 highlighted](docs/images/files.png) | ![Keyword search results for res.redirect with matching lines marked](docs/images/search.png) |

## How it works

```mermaid
flowchart LR
    browser["React app"] -- "JSON + Bearer token" --> api["FastAPI server"]
    api --> db[("Postgres + pgvector")]
    api -- "file list, one tarball" --> github["GitHub API"]
    api -- "embeddings" --> voyage["Voyage AI"]
    api -- "question + numbered sources" --> llm["AI model<br/>(Gemini, Groq or Claude)"]
```

1. **Index.** The server lists the repository's files, picks the useful ones
   from their paths and sizes, downloads one tarball of the commit and reads
   it in memory. Each file is split into chunks along functions, classes and
   headings, with exact line ranges. Repository code is never executed.
2. **Search.** Keyword search scores chunks with simple, explainable rules.
   Semantic search compares embeddings inside Postgres with pgvector. Hybrid
   search merges both rankings with reciprocal rank fusion.
3. **Answer.** The best chunks go to the AI model as numbered sources, marked as
   untrusted content. The server maps each `[S1]` in the answer back to a
   real file and line range, and drops any reference it didn't provide.

More in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Evaluation

26 questions about [expressjs/express](https://github.com/expressjs/express),
each with the files that answer it. Keyword retrieval, measured on a real run:

| Mode | Hit@1 | Hit@3 | Hit@5 | Hit@10 | MRR |
|---|---|---|---|---|---|
| Keyword | 0.77 | 0.88 | 0.92 | 1.00 | 0.836 |

Semantic, hybrid and answer quality are measured by the same script once
embeddings and AI model keys are configured; they haven't been run yet.
Method, per-question results and limitations: [EVALUATION.md](docs/EVALUATION.md).

## Run it locally

You need Docker, [uv](https://docs.astral.sh/uv/) and Node.js 22 or newer.

**1. Database** (Postgres 17 with pgvector, on port 5433):

```bash
docker compose up -d db
```

**2. API** (uv installs Python 3.14 and the dependencies):

```bash
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

**3. Frontend**, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, create an account and add a repository.

Without any keys, indexing, browsing and keyword search work. To turn on the
rest, edit `backend/.env`:

- **Answers, guides and wikis.** Set `GROQ_API_KEY`
  ([GroqCloud](https://console.groq.com/keys)), `GEMINI_API_KEY`
  ([Google AI Studio](https://aistudio.google.com/apikey)) or, best, both: each
  has three free models with their own limits, and when one is busy Gitlas asks
  the next. On a free tier the provider may use what Gitlas sends (public code
  and your questions) to improve its products. Free tiers are small: Groq's
  allowed 100 requests a day for each model on 22 December 2026, and a wiki
  takes one request per page plus one for its outline. For Claude, sign in with `ant auth login`
  (a Claude Console account; no key to copy) or set `ANTHROPIC_API_KEY`.
- **Semantic and hybrid search.** Set `VOYAGE_API_KEY` from
  [Voyage AI](https://dash.voyageai.com), then re-index.
- **Continue with GitHub** (optional). Make an
  [OAuth app](https://github.com/settings/developers) with the redirect URI
  `http://localhost:5173/sign-in/github`, then set `GITHUB_CLIENT_ID` and
  `GITHUB_CLIENT_SECRET`.
- **Continue with Google** (optional). Make an
  [OAuth client](https://console.cloud.google.com/auth/clients) of type "Web
  application" with the redirect URI `http://localhost:5173/sign-in/google`,
  then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Higher GitHub limits** (optional). Set `GITHUB_TOKEN` to a fine-grained
  token with read-only access to public repositories.

## Tests

```bash
cd backend && uv run pytest
```

```bash
cd frontend && npm test
```

The backend tests run against a separate `gitlas_test` database and never
call GitHub, Voyage AI or an AI model: they use fakes. CI runs lint, type checks
and both test suites on every push.

## Project layout

```
backend/
  app/            FastAPI app: routes, indexing, search, assistant
  alembic/        database migrations
  eval/           evaluation questions and raw results
  tests/          pytest suite
frontend/
  src/pages/      one component per screen
  src/components/ shared UI: code viewer, Markdown with citations, palette
  src/lib/        API client, data hooks, small tested helpers
docs/             architecture, database, API, deployment, evaluation, learning guide
```

## Documentation

| Document | What's in it |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit, indexing, search, answers, security |
| [DATABASE.md](docs/DATABASE.md) | Tables, relationships, migrations |
| [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | Every endpoint, with examples and errors |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Vercel and Neon, step by step |
| [EVALUATION.md](docs/EVALUATION.md) | How retrieval and answers are measured, and the results |
| [LEARNING_GUIDE.md](docs/LEARNING_GUIDE.md) | A six-week plan for studying this codebase |
| [DECISIONS.md](docs/DECISIONS.md) | Why the main choices were made |
| [DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md) | What's done and what's next |

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router |
| Backend | Python 3.14, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Database | PostgreSQL 17 with pgvector |
| AI | Voyage AI embeddings (`voyage-code-4`); answers from Gemini, Groq or Claude, whichever has a key |
| Deployment | Vercel (frontend and API), Neon (database) |
