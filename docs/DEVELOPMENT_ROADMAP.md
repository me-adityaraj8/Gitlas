# Development roadmap

Each phase leaves the application runnable. A phase is done when its checklist is complete, its tests pass, and the work is committed and pushed. Phase-end commits are tagged (`phase-1-foundation`, …).

## Phase 1 — Foundation
- [x] FastAPI app with settings from environment variables
- [x] PostgreSQL + pgvector in Docker for local development
- [x] SQLAlchemy models and the first Alembic migration
- [x] `GET /api/health` reporting API and database status
- [x] React + TypeScript + Tailwind app that shows live API and database status
- [x] Test setup: pytest (backend), Vitest (frontend)

## Phase 2 — GitHub ingestion
- [x] Parse and validate repository URLs (owner/name only; we never fetch the URL a user types)
- [x] Repository metadata, default branch, commit SHA, languages
- [x] Recursive file tree; eligibility rules (allowed extensions, skipped folders, lockfiles, binaries, size limits)
- [x] Download the snapshot as one tarball and read it while it arrives
- [x] Clear errors for missing/private repos, rate limits and oversized repos

## Phase 3 — Processing and indexing
- [x] Chunking: Python (`ast`), JavaScript/TypeScript (top-level declarations), Markdown (headings), JSON (whole file), line windows as fallback
- [x] Function/class names and start/end lines on every chunk
- [x] Background indexing job with stages and progress stored in Postgres
- [x] Failure handling, restart recovery, duplicate prevention
- [x] Secret filtering before storage
- [x] Import graph: Python, JavaScript, TypeScript, Java, C and C++ imports resolved to files, plus external packages
- [x] Repository insights: languages, main folders, entry points, scripts and dependencies, tests/CI/Docker signals

## Phase 4 — Search
- [x] Keyword search over code, file paths and symbol names
- [x] Embeddings (Voyage `voyage-code-4`) stored in pgvector
- [x] Semantic search with cosine distance
- [x] Hybrid search (reciprocal rank fusion)

## Phase 5 — RAG assistant
- [x] Retrieval → context selection → grounded prompt → AI model → citations
- [x] Server-side citation mapping (source id → file and lines)
- [x] "Insufficient evidence" handling and prompt-injection rules
- [x] Conversations with follow-up questions
- [x] Token usage and latency recorded per answer
- [x] Repository guide: a generated, cited onboarding overview saved per indexed commit
- [x] Starter questions and a "questions left today" counter

## Phase 6 — Frontend
- [x] Landing, sign-in/sign-up, dashboard, add repository
- [x] Repository overview with indexing progress
- [x] File explorer with syntax-highlighted code viewer
- [x] Code search (keyword / semantic / hybrid)
- [x] Assistant with Markdown answers and clickable citations
- [x] Conversation history; loading, empty and error states
- [x] Repository workspace: Overview (guide + insights), Files, Architecture, Search, Assistant, Notes
- [x] ⌘K command palette; "Open on GitHub" links to the indexed commit and lines; files-involved row under answers

## Phase 7 — Evaluation
- [x] Question set with known relevant files for a pinned public repository
- [x] Hit Rate@K and MRR for keyword, semantic and hybrid retrieval (`app/evaluation.py`)
- [x] Citation accuracy, unsupported-answer rate, latency and token usage for answers (`--answers`)
- [x] Keyword results recorded from a real run in `docs/EVALUATION.md`
- [ ] Semantic, hybrid and answer results (need an embeddings key and an AI model key)

## Phase 8 — Security and reliability
- [x] Accounts (Argon2 passwords, hashed session tokens)
- [x] Sign-in with GitHub and Google (OAuth with `state` and PKCE)
- [x] Per-user data isolation on every repository, file and conversation route
- [x] Rate limits on sign-in attempts and on requests per IP
- [x] Limits on questions per day and repositories per user
- [x] Safe error responses and request logging
- [x] CI on every push (`.github/workflows/ci.yml`)

## Phase 9 — Deployment and documentation
- [x] Vercel (frontend and API) and Neon (database) configuration
- [x] Deployment guide and environment variables
- [x] Final README with architecture diagram, screenshots and evaluation results
- [x] Learning guide for studying the codebase
- [x] Deployed: https://gitlas.com

## Phase 10 — Repository wiki
- [x] Gemini and Groq as model providers with free tiers, beside Claude
- [x] A wiki written in the background after indexing: a planned outline, then cited pages
- [x] A Wiki tab in each repository, and a public page at `/owner/name`
- [x] Wikis private until their owner shares them
- [x] One compressed request per wiki, with an ETag; none when changing pages
- [x] Mermaid diagrams, loaded only when a wiki has one
- [x] Landing page: open a wiki from a GitHub link, and example wikis
- [x] A wiki written by a real model (expressjs/express, with Gemini's free tier) and checked against the code
- [x] Writing again fills in only the missing pages
- [x] Free models back each other up; the matching code when none can answer
- [x] Repositories ready in seconds: embeddings made afterwards, wiki pages written side by side
- [x] Contributors, license and activity from GitHub in answers
- [x] Notes page: files, questions and to-dos recognised while writing, saved automatically
- [ ] README screenshot of a complete real wiki

## Phase 11 — Changes, issues and the past
- [x] Pull requests: what a change could reach on the map, and the tests worth rerunning
- [x] First issues: beginner issues with the files they are probably about, from safest to riskiest
- [x] The guesses about issues measured on 152 fixed issues (`app/evaluation_issues.py`)
- [x] Time travel: the import graph at up to seven past versions, with a slider

## Phase 12 — Gitlas in other AI apps
- [x] MCP server with seven read-only tools: list, overview, files, search, read, change impact, wiki
- [x] A key per account, and a panel at the bottom right with the setup for each app

Ideas taken from studying similar products are listed, with reasons, in [PRODUCT_RESEARCH.md](PRODUCT_RESEARCH.md).
