# Product research: a similar tool

On 19 December 2026 we looked at [repolens.live](https://www.repolens.live/), a public product that does something close to ReadTheRepo. This project was first called RepoLens too, and was renamed ReadTheRepo the same day so the two can't be confused. We only looked at its public pages: the landing page, its static demo workspace, the sign-up form and the empty dashboard shell. We didn't create an account, use its API, or read its source code. Nothing here is copied. The list below records which ideas we took into our own design and which we left out, with reasons.

## What it offers

- **Repository workspace.** A header shows the repository name, main language, file count and stars, with a link to GitHub. Below it are a chat panel and a tabbed panel with *Docs* (a generated overview with key directories and an architecture summary), *Files*, *Architecture*, *Notes* and *Insights*.
- **Chat answers that list the files involved.** These are file names only, with no line numbers.
- **Suggested questions** in an empty chat, and a counter of questions left.
- **A command palette** opened with ⌘K, plus a sidebar: Workspace, Repositories, Analysis, History, Billing, Settings.
- **Email and password sign-up.**
- **Stated stack:** Next.js, Node.js, TypeScript, Prisma, BullMQ (a Redis job queue), pgvector, embeddings, RAG.

## What we adopt, in our own design

| Idea | How ReadTheRepo does it |
|---|---|
| Generated repository overview | **Repository guide**: an onboarding overview written by Claude, generated on request and saved for the indexed commit. Like answers, every claim cites `[S#]` sources that link to exact lines. |
| Architecture view | **Import graph**, built while indexing from Python, JavaScript and TypeScript imports. It's deterministic and needs no AI. The Architecture tab shows the most depended-on files, which folders depend on which, and external packages. The file viewer shows "imports" and "imported by". |
| Insights | **Repository insights** computed while indexing: languages by files and lines, main folders, likely entry points, scripts and dependencies from `package.json` / `pyproject.toml` / `requirements.txt`, whether tests, CI, Docker and a licence exist, the largest files, and why files were skipped. |
| Files involved | A row of cited files under every answer. Each opens the code viewer at the cited lines. |
| Suggested questions | Starter questions built from the repository's own entry points and most-imported files. |
| Questions left | A "questions left today" counter from the existing daily limit. |
| ⌘K palette | Jump to a repository or file, run a code search, or ask the assistant. |
| Open on GitHub | Links point at the indexed commit and line range, not just the repository. |
| Notes | Private Markdown notes for each repository. |

## What we leave out

- **Billing and pricing.** There are no payments in a portfolio project.
- **Share links.** Publishing conversations would open a path for exposing data. Per-user isolation matters more here.
- **Multiple workspaces and notifications.** One user has one workspace. Indexing progress shows in the app.
- **A job queue (BullMQ or similar).** FastAPI background tasks are enough for one server. If indexing moves to separate workers, the upgrade path is a Redis-backed queue such as RQ, arq or Celery (see `DECISIONS.md`).
- **A live demo without signing in.** It would need a shared account, which can be abused. The landing page shows a preview of the interface instead.

## Where we differ on purpose

- **Citations go to line ranges, not only file names.** The server checks each one, and invalid citation ids are dropped.
- **The assistant can say the evidence is insufficient.** It labels assumptions and treats repository content as untrusted data.
- **Retrieval is measured.** We report Hit Rate@K and MRR for keyword, semantic and hybrid search on a pinned repository, with results recorded from real runs.
