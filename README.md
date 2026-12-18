# RepoLens

RepoLens indexes a public GitHub repository and lets you explore it: browse its files, search the code by keyword or by meaning, and ask questions that are answered from the actual source, with file and line references.

> Status: in development. See [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md).

## Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Database | PostgreSQL with pgvector |
| AI | Voyage AI embeddings, Anthropic Claude for answers |
| Integrations | GitHub REST API |
| Deployment | Vercel (frontend), Render (backend), Supabase (database) |
