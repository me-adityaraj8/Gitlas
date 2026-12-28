<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/gitlas-dark.svg">
  <img src="docs/images/gitlas-light.svg" alt="Gitlas" width="220">
</picture>

**An atlas for your Git: map any public GitHub repository, read its wiki, and ask questions answered with the exact lines of code**

<a href="https://github.com/me-adityaraj8/Gitlas/actions/workflows/ci.yml"><img src="https://github.com/me-adityaraj8/Gitlas/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" height="28"></a> [![React 19](docs/badges/react.svg)](https://react.dev) [![TypeScript](docs/badges/typescript.svg)](https://www.typescriptlang.org) [![Tailwind CSS](docs/badges/tailwindcss.svg)](https://tailwindcss.com) [![Python 3.14](docs/badges/python.svg)](https://www.python.org) [![FastAPI](docs/badges/fastapi.svg)](https://fastapi.tiangolo.com)<br>
[![PostgreSQL 17](docs/badges/postgresql.svg)](https://www.postgresql.org) [![MCP server](docs/badges/mcp.svg)](https://modelcontextprotocol.io) [![Groq](docs/badges/groq.svg)](https://groq.com) [![Gemini](docs/badges/gemini.svg)](https://ai.google.dev) [![Docker](docs/badges/docker.svg)](https://www.docker.com) [![Vercel](docs/badges/vercel.svg)](https://vercel.com) [![GitHub Actions](docs/badges/github-actions.svg)](https://github.com/features/actions)

[**gitlas.com**](https://gitlas.com) &nbsp;•&nbsp; [Example wiki](https://gitlas.com/pallets/itsdangerous) &nbsp;•&nbsp; [Architecture](#architecture) &nbsp;•&nbsp; [AI engineering](#ai-engineering) &nbsp;•&nbsp; [Evaluation](#evaluation) &nbsp;•&nbsp; [Getting started](#getting-started) &nbsp;•&nbsp; [Decisions](docs/DECISIONS.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/impact-dark.webp">
  <img src="docs/images/impact-light.webp" alt="The impact view for src/flask/ctx.py in Flask: arrows lead from the file to the 5 files that import it and on through the examples and tests, 74 files in all">
</picture>

<sub>What a change to one file in <a href="https://github.com/pallets/flask">Flask</a> could reach: 5 files directly, 69 more through them, and 44 tests worth rerunning</sub>

</div>

## Overview

Gitlas helps a developer find their way around an unfamiliar codebase. It indexes a public GitHub repository, draws how its files connect, writes a wiki about it, and answers questions in plain words. Every answer links to the lines of code it is based on.

Ordinary code does everything that can be worked out exactly, such as which file imports which, what a change could reach and where a citation points. AI models only write text, from code that was found first, and the server checks their citations before anyone sees them.

| Right file in the top five | Ready to browse | Automated tests | Price |
|:-:|:-:|:-:|:-:|
| **24 of 26** questions | **4.9 s**, for 41 files | **531** | **Free** |

Each figure comes from a recorded run. The [evaluation](#evaluation) section describes the methods and their limits.

## The problem

Search finds text, and a general chatbot may never have seen the code. The questions a newcomer really asks need the structure of the project, or evidence from it:

| Question about Flask | What Gitlas shows | Worked out by |
|---|---|---|
| What could a change to `src/flask/ctx.py` break? | 5 files directly, 69 more through them, and 44 tests to rerun | Code |
| What could pull request 5918 affect? | It changes 5 files and could reach 70 more, with 27 tests to rerun | Code |
| How does `from_prefixed_env` work? | An explanation that cites lines 126 to 185 of `src/flask/config.py` | AI, with checked citations |
| When did the code move to `src`? | Past releases as maps, with the old folder gone and the new one risen | Code |

These are the results shown in the pictures on this page.

## Features

### Every repository is a map

The Repositories page draws each repository as a sheet of an atlas. Its main folders become land: the more files a folder has, the more hills it gets. Questions, the map, the wiki and the files are one click away.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/sheets-dark.webp">
  <img src="docs/images/sheets-light.webp" alt="Three repositories as relief maps with their folders named on the land: Flask, Express and NOCA. Under each map are its languages, its number of files and links to Ask, Map, Wiki and Files">
</picture>

### Ask, then check the answer

The answer is written from the code that was found, and each number opens the lines behind it, side by side with the text. Every answer also says how well the code supports it, and what is missing when the code does not settle the question.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/ask-dark.webp">
  <img src="docs/images/ask-light.webp" alt="An answer about Flask's from_prefixed_env with numbered citations; beside it, the cited lines 126 to 185 of src/flask/config.py are highlighted">
</picture>

### A wiki for each repository

Gitlas writes up to 12 linked pages, with references to the code and diagrams where they help. A wiki is private until its owner shares it. Anyone can then read it at the same path as on GitHub: `github.com/pallets/itsdangerous` becomes [`gitlas.com/pallets/itsdangerous`](https://gitlas.com/pallets/itsdangerous).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/wiki-dark.webp">
  <img src="docs/images/wiki-light.webp" alt="The Timed Signing page of the itsdangerous wiki: a numbered list of pages, a paragraph that cites timed.py, and a sequence diagram of signing and checking a value">
</picture>

### Check a pull request before merging

Pick an open pull request or paste a link. Gitlas shows the files it changes, everything they could affect, and the tests worth rerunning. If it moves or deletes a file that others still import, that warning comes first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/pull-request-dark.webp">
  <img src="docs/images/pull-request-light.webp" alt="Pull request 5918 of Flask: it changes 5 files and could reach 70 more. Beside the list of 27 tests to rerun, a map leads from the changed files to everything that imports them">
</picture>

### Travel through its past

Up to seven past releases, each drawn as a sea chart. Every folder is an island and every file a dot on it. The slider plays folders rising, growing and sinking. Here, Flask has just moved its code from `flask` to `src`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/time-travel-dark.webp">
  <img src="docs/images/time-travel-light.webp" alt="Flask 1.1.1 as a sea chart: the flask and scripts folders are empty outlines marked gone, while src, tests and examples are islands full of dots. Below it, a slider runs from version 0.12.3 in 2018 to today">
</picture>

### More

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
    <td valign="top"><strong>Architecture.</strong> A flowchart of what sits on top and what everything leans on, by folder or by file.</td>
    <td valign="top"><strong>Search.</strong> By exact name, by meaning, or by both merged into one ranking.</td>
  </tr>
</table>

- **First issues.** A repository's open beginner issues, from the safest to the riskiest, each with the files it is probably about and why.
- **MCP server.** Claude Code, Cursor, VS Code, Codex and other AI apps can [use Gitlas as a tool](#connect-an-ai-app).
- **File explorer.** Syntax highlighting, links to line ranges, and what each file imports and is imported by.
- **Private notes.** They mark the files they name, and gather questions and to-dos.
- **Command palette.** `⌘K` or `Ctrl K` jumps to any file or page.

## Architecture

<p align="center">
<picture>
  <source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="docs/images/system-phone-dark.svg">
  <source media="(max-width: 767px)" srcset="docs/images/system-phone-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/system-dark.svg">
  <img src="docs/images/system-light.svg" alt="System diagram. Browsers open the React site, which gets JSON from the FastAPI server. AI apps reach the same server over MCP. Both parts are one Vercel project. The server keeps everything in PostgreSQL on Neon and calls GitHub, Groq, Gemini and, optionally, Voyage AI.">
</picture>
</p>

One FastAPI server does all the work, and one PostgreSQL database holds all the data, including the vectors. There is no separate queue, cache or vector database to run.

A new repository passes through these stages. It is ready to use after the third, while the last two continue in the background.

| Stage | Action | Done by |
|---|---|---|
| **Select** | Download one commit as a single archive and choose the useful files by path and size as it arrives | Code |
| **Read** | Decode the chosen files and redact strings that look like secrets | Code |
| **Chart** | Split files along functions, classes and headings, and record which file imports which | Code |
| **Write** | Plan the wiki, then write its pages side by side | AI, with checked citations |
| **Embed** | Store a vector for each piece of code, for search by meaning | Embedding model, if a key is set |

## Technology stack

| Layer | Technologies |
|---|---|
| Site | [![React 19](docs/badges/react.svg)](https://react.dev) [![TypeScript](docs/badges/typescript.svg)](https://www.typescriptlang.org) [![Vite](docs/badges/vite.svg)](https://vite.dev) [![Tailwind CSS](docs/badges/tailwindcss.svg)](https://tailwindcss.com) [![TanStack Query](docs/badges/tanstack-query.svg)](https://tanstack.com/query) |
| Server | [![Python 3.14](docs/badges/python.svg)](https://www.python.org) [![FastAPI](docs/badges/fastapi.svg)](https://fastapi.tiangolo.com) [![Pydantic](docs/badges/pydantic.svg)](https://docs.pydantic.dev) [![SQLAlchemy](docs/badges/sqlalchemy.svg)](https://www.sqlalchemy.org) |
| Database and vector search | [![PostgreSQL 17](docs/badges/postgresql.svg)](https://www.postgresql.org) [![pgvector](docs/badges/pgvector.svg)](https://github.com/pgvector/pgvector) |
| Language models | [![Groq](docs/badges/groq.svg)](https://groq.com) [![Gemini](docs/badges/gemini.svg)](https://ai.google.dev) on free tiers, or [![Claude](docs/badges/claude.svg)](https://platform.claude.com) |
| Embeddings, optional | [![Voyage AI](docs/badges/voyage-ai.svg)](https://www.voyageai.com) |
| Access for AI apps | [![MCP server](docs/badges/mcp.svg)](https://modelcontextprotocol.io) |
| Tests | [![pytest](docs/badges/pytest.svg)](https://docs.pytest.org) [![Vitest](docs/badges/vitest.svg)](https://vitest.dev) [![GitHub Actions](docs/badges/github-actions.svg)](https://github.com/features/actions) |
| Hosting | [![Vercel](docs/badges/vercel.svg)](https://vercel.com) [![Neon](docs/badges/neon.svg)](https://neon.com) |
| Local database | [![Docker](docs/badges/docker.svg)](https://www.docker.com) |

## AI engineering

The pipeline is written directly, without an agent framework, so every step can be read and tested on its own.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
  <img src="docs/images/how-it-works-light.svg" alt="A route map with PostgreSQL in the middle. A repository is split into chunks and stored there. From there one line leads to the wiki, one to the map, and one takes a question through search, the model and a citation check to the answer.">
</picture>

### Retrieval

Keyword search ranks pieces of code with simple rules that can be explained, such as a bonus when a function is named after the query. Semantic search compares embeddings inside PostgreSQL. Hybrid search merges both with reciprocal rank fusion, so the two kinds of score never need a common scale ([`search.py`](backend/app/search.py)). If semantic search is unavailable, keyword results are shown with the reason.

### Checked citations

The model receives up to eight pieces of code as numbered sources and must cite them by number. The server turns each number back into a file and a line range from its own list, and removes any number it did not hand out ([`rag.py`](backend/app/rag.py)). A citation can therefore never point at code that was not retrieved.

### Model fallback

With both free keys, six models back each other up ([`providers.py`](backend/app/providers.py), [`fallback.py`](backend/app/fallback.py)). A model that reaches its limit rests for as long as its provider asks, and the next one answers. If none can, the matching code is shown instead of an error, and the question does not count towards the daily limit.

### Wiki generation

One request plans the outline as JSON, and one request writes each page, several at a time ([`wiki.py`](backend/app/wiki.py)). Files that do not exist are dropped from the plan. If the plan cannot be read, an outline is built from the main folders. Each page is saved when it is finished, so a second attempt writes only the missing ones.

### MCP server

Seven read-only tools let an AI app list repositories and files, search and read code, read the wiki, and check what a change could break before making it ([`mcp_server.py`](backend/app/mcp_server.py)). They run inside the same API, answer from what indexing stored, and call no model.

### Protection against prompt injection

Code from a repository is written by strangers and is treated as data. Each source is wrapped in a tag that its text cannot close, and the instructions tell the model to ignore commands inside it. The model has no tools: it can only return text, and it never writes SQL or shell commands.

## Evaluation

**Finding the right file.** 26 questions about [expressjs/express](https://github.com/expressjs/express), each with the files that answer it. Keyword search on a laptop, 22 December 2026:

| Hit@1 | Hit@3 | Hit@5 | Hit@10 | MRR | Median time | 95th percentile |
|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| 0.77 | 0.88 | 0.92 | 1.00 | 0.836 | 68 ms | 107 ms |

**Guessing the files of an issue.** First issues names up to three files for each issue. 152 issues from four repositories, each already fixed by a merged pull request, 25 December 2026:

| The first file is right | One of the three is right | No guess made |
|:-:|:-:|:-:|
| 82 of 152 (54%) | 95 of 152 (63%) | 25 of 152 (16%) |

**Speed on gitlas.com.** One run with [pallets/itsdangerous](https://github.com/pallets/itsdangerous), 41 files, 24 December 2026:

| Repository ready to browse | Whole wiki, 8 pages | One answer |
|:-:|:-:|:-:|
| 4.9 s | 15 s | 2.8 s |

- **Scope.** Both tests are small regression checks, not benchmarks. The questions were written by the developer of Gitlas.
- **Not measured yet.** Semantic search, hybrid search and the quality of the answers.
- **Cost.** The first two tests call no AI model.

The methods, every single result and the limitations are in [EVALUATION.md](docs/EVALUATION.md). With Express indexed in a local copy, this repeats the first test from the `backend` folder:

```bash
uv run python -m app.evaluation
```

## Reliability and security

| Area | Approach |
|---|---|
| **Repository code** | Never executed and never unpacked to disk. Credential files are skipped, and likely secrets in other files are redacted before anything is stored or sent to a model |
| **Data isolation** | Every query for a repository includes the signed-in user. Someone else's repository gives the same 404 as one that does not exist |
| **Sharing** | Wikis are private until their owner shares them. Notes and conversations are never shared |
| **Sign-in** | Passwords are hashed with Argon2, and only a hash of each session token is stored. GitHub and Google sign-in use `state` and PKCE, and their access tokens are not kept |
| **Keys for AI apps** | A key opens only the read-only MCP server, is stored as a hash, and can be replaced or removed at any time |
| **File paths** | Looked up in the database, never on disk, so a request cannot reach the server's own files |
| **Background jobs** | A job that a restart or the host's time limit cuts off is marked as failed, so it never appears to run forever |
| **Limits** | 10 sign-in attempts in 5 minutes and 300 requests a minute per address, 50 questions a day per account |

[DECISIONS.md](docs/DECISIONS.md) explains the reasons for the main choices and what else was considered.

## Getting started

### Run Gitlas locally

[Docker](https://docs.docker.com/get-docker/), [uv](https://docs.astral.sh/uv/) and [Node.js](https://nodejs.org) 22.12 or newer are required. No keys or accounts are needed.

**1. Get the code and start the database**, PostgreSQL 17 with pgvector on port 5433:

```bash
git clone https://github.com/me-adityaraj8/Gitlas.git && cd Gitlas
docker compose up -d --wait db
```

**2. Start the API.** uv installs Python 3.14 and the dependencies:

```bash
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

**3. Start the site** in a second terminal, from the `Gitlas` folder:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>, create an account and add a repository.

### Turn on the AI and other features

Files, maps, pull request checks and keyword search work without any keys. The rest is switched on in `backend/.env`:

| To enable | Set | Where to get it |
|---|---|---|
| Answers, guides and wikis | `GROQ_API_KEY`, `GEMINI_API_KEY`, or both | [GroqCloud](https://console.groq.com/keys), [Google AI Studio](https://aistudio.google.com/apikey) (both have a free tier) |
| Answers from Claude instead | `ANTHROPIC_API_KEY` and `LLM_PROVIDER=claude` | [Claude Console](https://platform.claude.com) (paid) |
| Semantic and hybrid search | `VOYAGE_API_KEY`, then re-index | [Voyage AI](https://dash.voyageai.com) |
| Continue with GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | [OAuth app](https://github.com/settings/developers) with the redirect URI `http://localhost:5173/sign-in/github` |
| Continue with Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | [OAuth client](https://console.cloud.google.com/auth/clients) with the redirect URI `http://localhost:5173/sign-in/google` |
| Higher GitHub limits | `GITHUB_TOKEN` | A [fine-grained token](https://github.com/settings/personal-access-tokens) with read-only access to public repositories |

On a free tier, the provider may use what Gitlas sends (public code and your questions) to improve its products. Every setting and its default is in [`config.py`](backend/app/config.py).

### Connect an AI app

**Connect MCP**, at the bottom right of every page, makes a key and shows the setup for each app. For Claude Code it is one command:

```bash
claude mcp add --transport http --scope user gitlas https://gitlas.com/api/mcp --header "Authorization: Bearer YOUR_KEY"
```

The app can only read, and only the repositories in your account.

## Deployment

gitlas.com runs on free plans.

| Service | Role |
|---|---|
| [Vercel](https://vercel.com) | Serves the site and runs the API as a function, in one project |
| [Neon](https://neon.com) | Hosts the PostgreSQL database. Migrations run during each build |
| [Groq](https://groq.com) and [Gemini](https://ai.google.dev) | Write the answers and wikis on their free tiers |
| [GitHub Actions](https://github.com/features/actions) | Runs the linters, the type checks and all tests on every push to `main` |

The [deployment guide](docs/DEPLOYMENT.md) covers each step, from an empty project to a custom domain.

## Development

```bash
cd backend && uv run pytest
```

```bash
cd frontend && npm test
```

The backend tests need the local database running. They use their own `gitlas_test` database and stand-ins for GitHub, Voyage AI and the models, so they need no keys.

<details>
<summary><b>Project structure</b></summary>

| Path | Responsibility |
|---|---|
| `backend/app/routes/` | The HTTP endpoints |
| `backend/app/indexing.py`, `github_client.py`, `file_filter.py` | Read a repository and choose its files |
| `backend/app/chunking.py`, `code_graph.py` | Split code into pieces and find the imports |
| `backend/app/search.py`, `embeddings.py` | Keyword, semantic and hybrid search |
| `backend/app/rag.py`, `wiki.py` | Answers with citations, and wikis |
| `backend/app/providers.py`, `fallback.py` | The AI models and the order they are tried in |
| `backend/app/issue_files.py`, `timeline.py` | First issues and time travel |
| `backend/app/mcp_server.py` | The tools for AI apps |
| `backend/alembic/`, `backend/eval/` | Database migrations; evaluation questions and raw results |
| `frontend/src/pages/`, `components/` | One component per screen, and the parts they share |
| `frontend/src/lib/` | The API client, the import graph and what is drawn from it, with tests |

</details>

## Limitations

- **Languages.** Everything drawn from imports covers Python, JavaScript, TypeScript, Java, C and C++. Files in other languages can still be browsed, searched and asked about.
- **Imports are not everything.** Templates, configuration and modules chosen while a program runs do not appear in the graph. A file that could be reached is a lead, not proof that it will break.
- **Repositories.** Public ones only, up to 5,000 files and 30 MB of source each. A larger one is indexed in part: its main code first, tests last.
- **Semantic search.** It is off on gitlas.com for now, where search is by keyword.
- **AI apps.** Only apps that can send a key can connect. Those that need a sign-in window, such as claude.ai on the web, cannot yet.
- **Usage.** Gitlas is free, with no paid plan. Each account can add 10 repositories and ask 50 questions a day.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): indexing, search, answers and security in detail
- [Decisions](docs/DECISIONS.md): why the main choices were made
- [API](docs/API_DOCUMENTATION.md): every endpoint, with examples and errors
- [Database](docs/DATABASE.md): tables, relationships and migrations
- [Evaluation](docs/EVALUATION.md): methods and complete results
- [Deployment](docs/DEPLOYMENT.md): running Gitlas on Vercel and Neon
- [Learning guide](docs/LEARNING_GUIDE.md): a seven-week plan for studying this codebase
- [Roadmap](docs/DEVELOPMENT_ROADMAP.md): what is done and what comes next

## Author

Made by **Aditya**, computer science engineering student ([@me-adityaraj8](https://github.com/me-adityaraj8)).
