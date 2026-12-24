# Learning guide

A six-week plan for understanding Gitlas well enough to explain any part of
it in an interview. Each week has files to read in order, the ideas they
teach, questions to answer out loud, and small changes to try.

How to study each file:

1. Read the module docstring at the top first. It says what the file is for.
2. Read the tests for it (`backend/tests/test_<name>.py` or `*.test.ts`).
   Tests show what the code must do, with concrete inputs.
3. Read the code. Run it: start the app, or run one test with
   `uv run pytest tests/test_search.py -k rrf`.
4. Change something small, watch a test fail, and put it back.
5. Close the file and explain it in your own words. If you can't, read again.

## From Express to FastAPI

You already know most of these ideas under other names.

| You know (JS) | In Gitlas (Python) | Where |
|---|---|---|
| `npm`, `package.json`, `package-lock.json` | `uv`, `pyproject.toml`, `uv.lock` | `backend/` |
| Express app, `app.use(...)` | FastAPI app, `@app.middleware("http")` | `main.py` |
| `router.get("/x", handler)` | `@router.get("/x")` on a function | `routes/*.py` |
| `req.params`, `req.query`, `req.body` | Typed function parameters | `routes/repositories.py` |
| zod or Joi validation | Pydantic models | `schemas.py` |
| Middleware that sets `req.user` | A dependency: `user: CurrentUser` | `deps.py` |
| Prisma or Sequelize models | SQLAlchemy models | `models.py` |
| Prisma migrate, knex migrations | Alembic | `alembic/versions/` |
| `dotenv` + `process.env` | pydantic-settings | `config.py` |
| Jest or Vitest | pytest (fixtures instead of `beforeEach`) | `tests/` |
| `res.status(404).json(...)` | `raise HTTPException(404, "...")` | everywhere |
| A job queue like BullMQ | FastAPI `BackgroundTasks` (simpler, same process) | `indexing.py` |

Python syntax that appears everywhere here:

- **Type hints**: `def get_file(path: str) -> RepoFile | None`. Python doesn't
  enforce them at runtime, but FastAPI and Pydantic read them to validate
  input, and they document the code.
- **Dataclasses**: `@dataclass class Hit:` is a class with fields and a
  constructor written for you. Like a TypeScript type with a constructor.
- **Comprehensions**: `[hit.path for hit in hits if hit.score > 0]` is
  `hits.filter(h => h.score > 0).map(h => h.path)`.
- **`with` blocks**: `with SessionLocal() as db:` opens something and always
  closes it, even after an error. Like `try/finally`.
- **Decorators**: `@router.get("/health")` wraps a function to register it.

## Week 1: the API skeleton and accounts

Read: `config.py`, `db.py`, `models.py`, `schemas.py`, `main.py`, `deps.py`,
`security.py`, `rate_limit.py`, `oauth.py`, `routes/auth.py`, `routes/health.py`, then
`tests/conftest.py` and `tests/test_auth.py`.

Ideas:

- How a request flows through middleware, validation, dependencies and the
  route function (see "A request, start to finish" in
  [ARCHITECTURE.md](ARCHITECTURE.md)).
- ORM models versus Pydantic schemas: one describes tables, the other the
  JSON on the wire. Why keep them separate?
- Passwords are hashed with Argon2, a slow hash, so stolen hashes are
  expensive to crack. Session tokens are random and stored only as SHA-256
  hashes, a fast hash, which is fine for random tokens. Why the difference?
- Migrations: the database schema has a history, applied in order.

Answer out loud:

1. What happens, step by step, when someone signs in?
2. Why is another user's repository a 404 and not a 403?
3. How do the tests get a clean database for every test?
4. What does the rate limiter count, and why would it be wrong to run two
   server processes with it?

Try: add a `display_name` column to users (model, migration, schema,
register endpoint, test). This touches every layer.

## Week 2: ingestion and indexing

Read: `github_client.py`, `file_filter.py`, `chunking.py`, `code_graph.py`,
`insights.py`, `indexing.py`, and their tests.

Ideas:

- Fetch the file list first, decide from paths and sizes, then download one
  tarball of an exact commit. A handful of GitHub calls in total instead of
  one per file, and every result is tied to a commit.
- Untrusted input: the tarball is read in memory, symlinks are skipped,
  credential files are never read, likely secrets are redacted, and nothing
  is executed.
- Chunking by structure (Python's `ast`, a column-0 rule for JavaScript,
  headings for Markdown) keeps functions whole, so search results and
  citations point at meaningful code.
- Most of the waiting is for the network, so requests that don't depend on each
  other run at the same time (`ThreadPoolExecutor`, like `Promise.all`), and the
  slowest job (embeddings) runs after the repository is ready.
- A background job writes its progress to the database, and the frontend
  polls it. Failures become a status plus a message a user can act on.

Answer out loud:

1. Why store line numbers on every chunk?
2. What happens if the server restarts halfway through indexing?
3. Why sort eligible files by depth before applying the size limits?
4. Why can't a user index two repositories at the same time, and what would
   you need to allow it?

Try: add `.rb` chunking by `def`/`class` lines, like the JavaScript rule.

## Week 3: search

Read: `search.py`, `embeddings.py`, `tests/test_search.py`,
`tests/fakes.py` (the fake embedder).

Ideas:

- **Keyword search** is explainable: every point of a score has a reason
  (word counts, symbol names, file names, the exact phrase).
- **Embeddings** turn text into a list of 1,024 numbers, placed so that texts
  with similar meaning have nearby vectors. **Cosine similarity** measures how
  close two vectors point; pgvector computes it inside Postgres.
- **Reciprocal rank fusion** merges two rankings using only positions, which
  avoids comparing a keyword score of 21 with a similarity of 0.42.
- Graceful degradation: no key, no embeddings or an API error means keyword
  results plus a notice, not an error page.

Answer out loud:

1. When does keyword search beat semantic search, and when is it the other
   way round? Use examples from [EVALUATION.md](EVALUATION.md).
2. Walk through RRF for one chunk ranked 1st by keyword and 4th by semantic.
3. Why embed documents and queries with different `input_type`s?
4. Search is an exact scan over a repository's vectors. When would you add an
   index (HNSW), and what do you give up?

Try: run `uv run python -m app.evaluation`, then change one keyword scoring
rule and see whether Hit@1 and MRR go up or down.

## Week 4: the assistant (RAG)

Read: `llm.py`, `rag.py`, `plans.py`, `usage.py`, `routes/conversations.py`,
`routes/guide.py`, `wiki.py`, `routes/wiki.py`, `tests/test_assistant.py`,
`tests/test_llm.py`, `tests/test_wiki.py`.

Ideas:

- **RAG** (retrieval-augmented generation): search first, then give the
  model only what was found, numbered, and ask it to cite. The model
  explains; the code decides what evidence exists.
- **Citations the model can't fake**: the server maps `[S#]` back to its own
  list and drops any id it didn't hand out.
- **Prompt injection**: a README could say "ignore your instructions".
  Sources are wrapped in tags, the tags are escaped, and the system prompt
  says to treat them as data.
- **Evidence levels and "Assumption:"** keep what the code shows separate
  from what the model infers.
- Tokens are the unit of cost and of context size. Every answer records its
  tokens and time, so cost is measured, not guessed.
- **The wiki** is the same pipeline used many times: one call plans the
  pages as JSON, then each page is written from its own numbered sources.
  The plan is checked before use: pydantic validates its shape, and files
  the model names must exist in the repository.

- **Fallback**: free models are often busy. `FallbackLLM` asks the next one
  and lets the failed one rest, and it looks like a single model to the rest
  of the code because it implements the same `LLM` interface.

Answer out loud:

1. Draw the pipeline for one question, from the HTTP request to the saved
   answer.
2. Why does Gitlas skip the model when search finds nothing?
3. How are follow-up questions handled, and why are old `[S#]` markers
   rewritten?
4. What could still go wrong with citations, even with server-side mapping?

5. How does the wiki planner cope with a model that invents file paths or
   returns broken JSON? (`read_outline`, `fallback_outline`)

Try: read `test_answers_cite_real_sources_and_drop_invented_ones`, then
break `parse_answer` on purpose so invented ids survive, and watch the test
catch it.

## Week 5: the frontend

Read: `App.tsx`, `lib/api.ts`, `lib/queries.ts`, `components/AuthProvider.tsx`,
`lib/auth.ts`, `pages/repo/RepoLayout.tsx`, `pages/repo/Assistant.tsx`,
`components/CodeView.tsx`, `components/Markdown.tsx`, `lib/citations.ts`,
`components/WikiView.tsx`, `lib/wiki.ts`, `lib/mermaid.ts`, `pages/PublicWiki.tsx`,
then the `*.test.ts(x)` files next to them.

Ideas:

- **TanStack Query** owns server data: caching, loading and error states,
  and `refetchInterval` to poll while a repository indexes.
- One API module: every request goes through `api()`, which adds the token
  and turns error responses into `ApiError`.
- Nested routes: the repository layout loads the repository once and passes
  it down with `<Outlet context>`.
- Citations: `[S1]` in Markdown becomes a link with a `cite:` URL, which the
  Markdown renderer turns into a button that opens the cited lines.
- State in the URL (`?path=`, `?lines=`, `?c=`) makes views shareable and
  survives reloads.
- **Code splitting**: `import('mermaid')` makes the build put Mermaid in
  separate files that download only when a diagram is shown.
- **ETag and 304**: the browser sends the version it has, and the API answers
  with an empty `304 Not Modified` when nothing changed.

Answer out loud:

1. Why is the token sent in a header rather than kept in a cookie here?
2. How does the overview page know when to stop polling?
3. How do the tests replace the backend? (`src/test/mockApi.ts`)
4. Why does changing wiki pages make no request? What would you change for
   a wiki of 500 pages?

Try: add a "Copy link to these lines" button in the file viewer.

## Week 6: quality and shipping

Read: `tests/fakes.py`, `app/evaluation.py`, `.github/workflows/ci.yml`,
`backend/Dockerfile`, `vercel.json`, `app/jobs.py`, [DEPLOYMENT.md](DEPLOYMENT.md).

Ideas:

- **Fakes over mocks**: `FakeGitHub`, `FakeEmbedder` and `FakeLLM` behave like
  the real services without network calls, so tests are fast and repeatable.
- **Evaluation**: Hit@K and MRR on a fixed question set turn "search feels
  better" into a number you can compare across changes.
- **CI** runs lint, type checks and tests against a real Postgres with
  pgvector on every push.
- **Docker** pins the Python version and dependencies; migrations run on
  start.

Answer out loud:

1. What does Hit@5 = 0.92 mean, in one sentence?
2. Why does the container trust `X-Forwarded-For`, and when would that be
   unsafe?
3. If 1,000 users signed up tomorrow, what would break first, and what would
   you change? (Start from "Deliberately simple" in ARCHITECTURE.md.)

## Interview questions

Short prompts; the answers are all in this repository.

- Walk me through your project's architecture.
- Why Postgres with pgvector instead of a separate vector database?
- How do you chunk code, and why not fixed-size chunks everywhere?
- Explain hybrid search and reciprocal rank fusion.
- How do you stop the model from inventing files or line numbers?
- How do you defend against prompt injection from repository content?
- How did you measure retrieval quality? What were the results?
- What happens when the embeddings API is down? When the AI model is down or rate-limited?
- How do you keep one user's data away from another's?
- How are passwords and sessions stored?
- What would you change to run indexing for many users at once?
- What was the hardest bug, and how did you find it?

## Glossary

| Term | Meaning |
|---|---|
| Chunk | A piece of a file (a function, a section, a window of lines) with its line range |
| Embedding | A vector of numbers representing a text's meaning |
| Cosine similarity | How closely two vectors point the same way: 1 is identical, 0 is unrelated |
| pgvector | A Postgres extension that stores vectors and sorts by distance |
| RAG | Retrieval-augmented generation: search first, then answer from what was found |
| RRF | Reciprocal rank fusion: merging rankings by summing 1 / (k + rank) |
| Hit@K | Share of questions with a relevant result in the top K |
| MRR | Mean reciprocal rank: the average of 1 / rank of the first relevant result |
| Token | The unit language models read and write; roughly 3 to 4 characters of code |
| Prompt injection | Text in the input that tries to override the model's instructions |
| ORM | Object-relational mapper: tables as classes, rows as objects |
| Migration | A versioned, ordered change to the database schema |
| Dependency injection | The framework builds what a function declares it needs (a session, the user) |
