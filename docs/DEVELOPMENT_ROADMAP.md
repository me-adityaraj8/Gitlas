# Development roadmap

Each phase leaves the application runnable. A phase is done when its checklist is complete, its tests pass, and the work is committed and pushed. Phase-end commits are tagged (`phase-1-foundation`, …).

## Phase 1 — Foundation
- [ ] FastAPI app with settings from environment variables
- [ ] PostgreSQL + pgvector in Docker for local development
- [ ] SQLAlchemy models and the first Alembic migration
- [ ] `GET /api/health` reporting API and database status
- [ ] React + TypeScript + Tailwind app that shows live API and database status
- [ ] Test setup: pytest (backend), Vitest (frontend)

## Phase 2 — GitHub ingestion
- [ ] Parse and validate repository URLs (owner/name only; we never fetch the URL a user types)
- [ ] Repository metadata, default branch, commit SHA, languages
- [ ] Recursive file tree; eligibility rules (allowed extensions, skipped folders, lockfiles, binaries, size limits)
- [ ] Download the snapshot as one tarball and read it in memory
- [ ] Clear errors for missing/private repos, rate limits and oversized repos

## Phase 3 — Processing and indexing
- [ ] Chunking: Python (`ast`), JavaScript/TypeScript (top-level declarations), Markdown (headings), JSON (whole file), line windows as fallback
- [ ] Function/class names and start/end lines on every chunk
- [ ] Background indexing job with stages and progress stored in Postgres
- [ ] Failure handling, restart recovery, duplicate prevention
- [ ] Secret filtering before storage

## Phase 4 — Search
- [ ] Keyword search over code, file paths and symbol names
- [ ] Embeddings (Voyage `voyage-code-4`) stored in pgvector
- [ ] Semantic search with cosine distance
- [ ] Hybrid search (reciprocal rank fusion)

## Phase 5 — RAG assistant
- [ ] Retrieval → context selection → grounded prompt → Claude → citations
- [ ] Server-side citation mapping (source id → file and lines)
- [ ] "Insufficient evidence" handling and prompt-injection rules
- [ ] Conversations with follow-up questions
- [ ] Token usage and latency recorded per answer

## Phase 6 — Frontend
- [ ] Landing, sign-in/sign-up, dashboard, add repository
- [ ] Repository overview with indexing progress
- [ ] File explorer with syntax-highlighted code viewer
- [ ] Code search (keyword / semantic / hybrid)
- [ ] Assistant with Markdown answers and clickable citations
- [ ] Conversation history; loading, empty and error states

## Phase 7 — Evaluation
- [ ] Question set with known relevant files for a pinned public repository
- [ ] Hit Rate@K and MRR for keyword, semantic and hybrid retrieval
- [ ] Citation accuracy, unsupported-answer rate, latency and token usage for answers
- [ ] Results recorded from real runs in `docs/EVALUATION.md`

## Phase 8 — Security and reliability
- [ ] Accounts and per-user data isolation
- [ ] Rate limits (sign-in attempts, requests, questions per day, repositories per user)
- [ ] Safe error responses and request logging
- [ ] CI on every push

## Phase 9 — Deployment and documentation
- [ ] Render (API), Vercel (frontend), Supabase (database) configuration
- [ ] Deployment guide and environment variables
- [ ] Final README with architecture diagram, screenshots and evaluation results
- [ ] Learning guide for studying the codebase
