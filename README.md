<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/gitlas-dark.svg">
    <img src="docs/images/gitlas-light.svg" alt="Gitlas" width="220">
  </picture>
</h1>

<p align="center">
  <strong>An atlas for Git.</strong><br>
  Map any public GitHub repository, read its wiki, and ask questions<br>
  that are answered with the exact lines of code behind them.
</p>

<p align="center">
  <a href="https://gitlas.com"><strong>gitlas.com</strong></a> &nbsp;|&nbsp;
  <a href="https://gitlas.com/pallets/itsdangerous">Example wiki</a> &nbsp;|&nbsp;
  <a href="#quick-start">Quick start</a> &nbsp;|&nbsp;
  <a href="#documentation">Documentation</a>
</p>

<p align="center">
  <a href="https://github.com/me-adityaraj8/Gitlas/actions/workflows/ci.yml"><img src="https://github.com/me-adityaraj8/Gitlas/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/impact-dark.webp">
  <img src="docs/images/impact-light.webp" alt="The impact view for src/flask/ctx.py in Flask: arrows lead from the file to the 5 files that import it and on through the examples and tests, 74 files in all">
</picture>

<p align="center">
  <sub>What a change to one file in <a href="https://github.com/pallets/flask">Flask</a> could reach: 5 files directly, 69 more through them, and 44 tests worth rerunning.</sub>
</p>

## Why Gitlas

Reading an unfamiliar codebase starts with three questions: what is here, how do
the parts connect, and where does this behaviour live? Gitlas answers them from
the source, and shows its evidence each time.

- **Maps are parsed, not guessed.** Every arrow is an import found in the code.
  No model is involved, so no connection can be made up.
- **Answers can be checked.** A citation opens the file at the lines it refers
  to. The server resolves citations itself and drops any it can't match to code.
- **Uncertainty is stated.** Each answer says how well the code supports it, and
  what is missing when the code doesn't settle the question.

## Features

### Ask, then check the answer

Ask in plain words. The answer is written from the code that was found, and each
number opens the lines behind it, side by side with the text.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/ask-dark.webp">
  <img src="docs/images/ask-light.webp" alt="An answer about Flask's from_prefixed_env with numbered citations; beside it, the cited lines 126 to 185 of src/flask/config.py are highlighted">
</picture>

### A wiki for each repository

Once a repository is indexed, Gitlas writes up to 12 linked pages about it, with
references to the code and diagrams where they help. A wiki is private until its
owner shares it. Then anyone can read it at the same path as on GitHub: `github.com/pallets/itsdangerous` becomes
[`gitlas.com/pallets/itsdangerous`](https://gitlas.com/pallets/itsdangerous).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/wiki-dark.webp">
  <img src="docs/images/wiki-light.webp" alt="The Timed Signing page of the itsdangerous wiki: a numbered list of pages, a paragraph that cites timed.py, and a sequence diagram of signing and checking a value">
</picture>

### Architecture and search

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.webp">
        <img src="docs/images/architecture-light.webp" alt="Express as a flowchart: index.js imports express.js, which imports response.js, application.js and request.js; those import utils.js and view.js">
      </picture>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/search-dark.webp">
        <img src="docs/images/search-light.webp" alt="Keyword search for res.redirect in Express: the function in lib/response.js comes first, with the matching lines marked">
      </picture>
    </td>
  </tr>
  <tr>
    <td valign="top"><strong>See the structure.</strong> A flowchart of what sits on top and what everything leans on, by folder or by file.</td>
    <td valign="top"><strong>Find the code.</strong> Search by exact name, by meaning, or by both merged into one ranking.</td>
  </tr>
</table>

### Check a pull request

Pick an open pull request or paste a link. Gitlas shows the files it changes,
everything they could affect through imports, and the tests worth rerunning. If it
moves or deletes a file that others still import, that warning comes first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/pull-request-dark.webp">
  <img src="docs/images/pull-request-light.webp" alt="Pull request 5918 of Flask: it changes 5 files and could reach 70 more. Beside the list of 27 tests to rerun, a map leads from the changed files to everything that imports them">
</picture>

### Time travel

Gitlas reads up to seven past releases and draws each one as a sea chart. Every
folder is an island and every file is a dot on it. Drag the slider, or press
play, to watch folders rise, grow and sink. Below, Flask has just moved its code
from `flask` to `src`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/time-travel-dark.webp">
  <img src="docs/images/time-travel-light.webp" alt="Flask 1.1.1 as a sea chart: the flask and scripts folders are empty outlines marked gone, while src, tests and examples are islands full of dots. Below it, a slider runs from version 0.12.3 in 2018 to today">
</picture>

### Use it from your AI app

Gitlas is also an [MCP](https://modelcontextprotocol.io) server. Claude Code, Cursor,
VS Code, Codex and other apps can search your repositories, read files and wikis, and
check what a change could break before they make it. **Connect MCP**, at the bottom right
of every page, makes a key and shows the setup for each app. For Claude Code it is one
command:

```bash
claude mcp add --transport http --scope user gitlas https://gitlas.com/api/mcp --header "Authorization: Bearer YOUR_KEY"
```

The app can only read, and only the repositories in your account.

### Also included

- **First issues** for newcomers: a repository's open beginner issues, from the
  safest to the riskiest, each with the files it is probably about and why.
- **File explorer** with syntax highlighting, links to line ranges, and what each
  file imports and is imported by.
- **Command palette** (`⌘K` or `Ctrl K`) to jump to any file or page.
- **Repository guide and starter questions** for a first visit.
- **Private notes** that mark the files you name, and gather your questions and to-dos.
- **Sign-in** with GitHub, Google, or an email address and password.
- **Light and dark themes**, like the pictures on this page.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
  <img src="docs/images/how-it-works-light.svg" alt="A route map with PostgreSQL in the middle. A repository is split into chunks and stored there. From there one line leads to the wiki, one to the map, and one takes a question through search, the model and a citation check to the answer.">
</picture>

1. **Index.** Gitlas lists the files of one commit, picks the useful ones by path
   and size, and downloads a single archive that it reads in memory. Files are
   split along functions, classes and headings, with exact line ranges.
2. **Retrieve.** Keyword search ranks chunks with simple, explainable rules.
   Semantic search compares embeddings inside PostgreSQL with pgvector. Hybrid
   search merges both rankings with reciprocal rank fusion.
3. **Answer.** The best chunks go to the model as numbered sources. The server
   turns each number in the reply back into a file and line range, and removes
   any number it didn't hand out.
4. **Fall back.** With free Groq and Gemini keys, up to six models back each other
   up. If none can answer, the matching code is shown instead of an error.

The retrieval pipeline is written directly, without an agent framework, so every
step can be read and tested. The reasons for this and the other main choices are
in [DECISIONS.md](docs/DECISIONS.md).

### Security

- Code from a repository is never executed, and never unpacked to disk.
- Dependencies, build output and credential files are skipped, and strings that
  look like secrets are redacted before anything is stored or sent to a model.
- Retrieved code is given to the model as untrusted data, not as instructions.
- Passwords are hashed with Argon2. Only a hash of each session token is stored,
  and signing in with GitHub or Google uses `state` and PKCE.
- An AI app connects with a key of its own, which opens only the read-only MCP server
  and can be replaced or removed at any time. It never sees notes or conversations.
- Someone else's repository gives the same 404 as one that doesn't exist.

## Results

Every number comes from a recorded run.

**Finding the right file.** 26 questions about
[expressjs/express](https://github.com/expressjs/express), each with the files
that answer it, using keyword search on a laptop (22 December 2026):

| Hit@1 | Hit@3 | Hit@5 | Hit@10 | MRR | Median time | 95th percentile |
|---|---|---|---|---|---|---|
| 0.77 | 0.88 | 0.92 | 1.00 | 0.836 | 68 ms | 107 ms |

**Guessing the files of an issue.** First issues names up to three files for each
issue. Tested on 152 issues from four repositories that a merged pull request
had already fixed (25 December 2026):

| The first file is right | One of the three is right | No guess made |
|---|---|---|
| 82 of 152 (54%) | 95 of 152 (63%) | 25 of 152 (16%) |

**Speed on gitlas.com.** One run with
[pallets/itsdangerous](https://github.com/pallets/itsdangerous), 41 files
(24 December 2026):

| Repository ready to browse | Whole wiki, 8 pages | One answer |
|---|---|---|
| 4.9 s | 15 s | 2.8 s |

Both tests are small regression checks, not benchmarks. Semantic search, hybrid
search and answer quality haven't been evaluated yet. The methods, every single
result and the limitations are in [EVALUATION.md](docs/EVALUATION.md).

## Quick start

You need [Docker](https://docs.docker.com/get-docker/),
[uv](https://docs.astral.sh/uv/) and [Node.js](https://nodejs.org) 22.12 or newer.

**1. Get the code and start the database** (PostgreSQL 17 with pgvector, on port 5433):

```bash
git clone https://github.com/me-adityaraj8/Gitlas.git
cd Gitlas
docker compose up -d db
```

**2. Start the API** (uv installs Python 3.14 and the dependencies):

```bash
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

**3. Start the site**, in a second terminal, from the `Gitlas` folder:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>, create an account and add a repository.

### Configuration

Indexing, browsing, maps and keyword search work without any keys. The rest is
switched on in `backend/.env`:

| To enable | Set | Where to get it |
|---|---|---|
| Answers, guides and wikis | `GROQ_API_KEY`, `GEMINI_API_KEY`, or both | [GroqCloud](https://console.groq.com/keys), [Google AI Studio](https://aistudio.google.com/apikey) (both have a free tier) |
| Answers from Claude instead | `ANTHROPIC_API_KEY` and `LLM_PROVIDER=claude` | [Claude Console](https://platform.claude.com) (paid) |
| Semantic and hybrid search | `VOYAGE_API_KEY`, then re-index | [Voyage AI](https://dash.voyageai.com) |
| Continue with GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | [OAuth app](https://github.com/settings/developers) with the redirect URI `http://localhost:5173/sign-in/github` |
| Continue with Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | [OAuth client](https://console.cloud.google.com/auth/clients) with the redirect URI `http://localhost:5173/sign-in/google` |
| Higher GitHub limits | `GITHUB_TOKEN` | A [fine-grained token](https://github.com/settings/personal-access-tokens) with read-only access to public repositories |

On a free tier, the provider may use what Gitlas sends (public code and your
questions) to improve its products. Every setting and its default is in
[`backend/app/config.py`](backend/app/config.py).

## Development

```bash
cd backend && uv run pytest
```

```bash
cd frontend && npm test
```

Backend tests need the database running. They use their own `gitlas_test`
database and never call GitHub, Voyage AI or a model. CI runs the linters, the
type checks and both test suites on every push to `main` and every pull request.

```
backend/
  app/              FastAPI app: routes, indexing, search, answers, wikis
  alembic/          database migrations
  eval/             evaluation questions and raw results
  tests/            pytest suite
frontend/
  src/pages/        one component per screen
  src/components/   shared UI: code viewer, map, Markdown with citations
  src/lib/          API client, data hooks, layout and other tested helpers
docs/               the documents listed below
```

| Layer | Built with |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router |
| Backend | Python 3.14, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Data | PostgreSQL 17 with pgvector |
| Models | Groq, Gemini or Claude for text; Voyage AI for embeddings |
| Hosting | Vercel for the site and the API, Neon for the database |

## Documentation

| Document | Contents |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How the parts fit together: indexing, search, answers, security |
| [Decisions](docs/DECISIONS.md) | Why the main choices were made, and what else was considered |
| [API](docs/API_DOCUMENTATION.md) | Every endpoint, with examples and errors |
| [Database](docs/DATABASE.md) | Tables, relationships and migrations |
| [Evaluation](docs/EVALUATION.md) | How search and issue guesses are measured, and the results |
| [Deployment](docs/DEPLOYMENT.md) | Running Gitlas on Vercel and Neon, step by step |
| [Learning guide](docs/LEARNING_GUIDE.md) | A seven-week plan for studying this codebase |
| [Roadmap](docs/DEVELOPMENT_ROADMAP.md) | What is done and what comes next |

## Current limits

- Public repositories only, up to 5,000 files and 30 MB of source each. In a
  larger one, the main code is indexed first and tests last.
- Everything drawn from imports covers Python, JavaScript and TypeScript: maps,
  architecture, pull request checks, first issues and time travel. Files in other
  languages can still be browsed, searched and asked about.
- Semantic search is off on gitlas.com for now; search there is by keyword.
- The MCP server needs an app that can send a key. Apps that only connect through a
  sign-in window, such as claude.ai on the web, can't use it yet.
- Gitlas is free, with no paid plan. Each account can add 10 repositories and
  ask 50 questions a day.

## Author

Made by **Aditya**, computer science engineering student
([@me-adityaraj8](https://github.com/me-adityaraj8)).
