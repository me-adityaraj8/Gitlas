# Decision log

Short records of the important technical decisions: what was chosen, what else was considered, and why.

## 1. One backend: FastAPI only
**Decision:** a single FastAPI service handles the API, indexing and the AI pipeline.
**Considered:** Express as the main API in front of a separate FastAPI "AI service".
**Why:** both services would only call hosted APIs (GitHub, Voyage, Anthropic) and the same database, so a second service adds a deploy, a network hop, service-to-service auth and shared-schema ownership without adding a capability. Split later only if one part needs to scale or deploy independently.

## 2. PostgreSQL + pgvector instead of a dedicated vector database
**Decision:** store chunks and their embeddings in the same Postgres database.
**Why:** one system to run; vectors live next to the metadata they describe, so filtering by repository and joining to files is plain SQL. A dedicated vector database such as Qdrant pays off at far larger scale than one repository per query, and it wouldn't make Gitlas faster: finding the nearest of 685 vectors takes about 3 ms in Postgres (measured on 22 December 2026), while making the vectors and writing the answer take seconds.

## 3. Exact vector search, no approximate index
**Decision:** semantic search scans the embeddings of one repository and sorts by cosine distance.
**Why:** every query is limited to a single repository (at most a few thousand chunks), so an exact scan is fast and always returns the true nearest neighbours. An HNSW index becomes worth it with hundreds of thousands of vectors per query.

## 4. Download the repository as one tarball, read it while it arrives
**Decision:** download the snapshot with one tarball request, read it as a stream, and keep only the most important files up to the limits.
**Considered:** fetching each file through the contents API; asking GitHub for the file list first, which is how it worked until 2026-12-29.
**Why:** unauthenticated GitHub API calls are limited to 60 per hour, so per-file fetching runs out after a few dozen files. Files are never extracted to disk and nothing from the repository is executed. The file list had to go because GitHub cuts it short for very large repositories, in alphabetical order, so a list of Linux ends inside `drivers` and never mentions `kernel`. The tarball names every file anyway. The cost: a very large repository is downloaded to the end, or for two minutes, even though most of it is left out.

## 5. Simple, structure-aware chunking
**Decision:** Python is split with the standard-library `ast` module (exact function/class boundaries); JavaScript/TypeScript by top-level declarations; Markdown by headings; small JSON files whole; anything else, or anything too long, in overlapping line windows.
**Considered:** tree-sitter parsers for every language.
**Why:** no extra dependencies and easy to read. The JavaScript/TypeScript heuristic relies on normal formatting (top-level code starts at column 0), which holds for almost all real projects; tree-sitter is the upgrade path if it proves insufficient.

## 6. Hybrid retrieval with reciprocal rank fusion
**Decision:** the assistant retrieves with both keyword and semantic search and merges the two rankings with reciprocal rank fusion (RRF).
**Why:** semantic search understands "where is authentication handled?" but is weak on exact identifiers like `parseConfig`; keyword search is the opposite. RRF combines rankings without having to calibrate their different score scales.

## 7. Citations are mapped by the server
**Decision:** each retrieved chunk is shown to the model as a numbered source (`S1`, `S2`, …). The model cites ids; the server maps ids to file paths and line ranges.
**Why:** the model never writes paths or line numbers itself, so it cannot invent a location. Citations to ids that were not provided are discarded and counted.

## 8. Accounts with opaque session tokens
**Decision:** email + password (hashed with Argon2). Sign-in returns a random token; only its SHA-256 hash is stored. The frontend sends it as `Authorization: Bearer …`.
**Considered:** JWTs; cookie sessions.
**Why:** opaque tokens can be revoked by deleting a row, and need no signing keys. A Bearer header also works when the site and the API are on different domains, where some browsers block cookies.

## 9. In-process background indexing
**Decision:** indexing runs as a FastAPI background task; its stage and progress are stored on the repository row and polled by the frontend. On startup, jobs left running by a previous process are marked failed so they can be retried.
**Considered:** Celery + Redis, or a Redis job queue such as RQ, arq or BullMQ (the queue a similar product uses).
**Why:** one process and no extra infrastructure. The trade-off is that a restart interrupts running jobs, which the recovery step makes visible. When indexing needs its own workers, the upgrade is a Redis-backed queue: the indexing function stays the same, only the code that starts it changes.

## 10. Synchronous SQLAlchemy and endpoints
**Decision:** plain `def` endpoints and a synchronous database session.
**Why:** easier to read and debug; FastAPI runs sync endpoints in a thread pool, which is plenty for this workload.

## 11. No LangChain or LangGraph
**Decision:** retrieval, prompt building and the model call are written directly.
**Why:** the pipeline is a few small functions; writing it directly keeps every step visible and testable.

## 12. Claude requests opt into server-side refusal fallback
**Decision:** when Claude is the provider, answers use `claude-opus-5-5` with the `server-side-fallback-2026-07-01` beta and `fallbacks: "default"`.
**Why:** if a safety classifier declines a request (for example, a question about security-related code), the API retries it on a fallback model in the same call instead of returning nothing.

## 13. Architecture views come from parsing, not from the model
**Decision:** the import graph and repository insights are computed while indexing, by parsing imports (Python `ast`, a regular expression for JavaScript/TypeScript) and reading manifests (`package.json`, `pyproject.toml`, `requirements.txt`). The model is used only for the written repository guide and answers.
**Why:** a graph built from real imports is exact, costs nothing per view and can't hallucinate an edge. The guide then cites these facts instead of guessing them.
**Drawing it:** the Architecture tab is a flowchart laid out by our own code (`archLayout.ts`). It shows folders in as much detail as fits 12 blocks, or single files when the repository is small, and leaves tests and examples out until asked, because they use the project rather than form part of it.

## 14. Renamed from RepoLens to Gitlas
**Decision:** the project, its code, docs and repository are called Gitlas (identifiers: `gitlas`), with the tagline "An atlas for your Git" (until 28 December: "An atlas for Git"). The logo is a G whose crossbar is a compass needle; it replaced a folded map on 22 December, which was hard to read at small sizes.
**Why:** repolens.live is a live product with the name RepoLens that does something similar. Gitlas joins Git and atlas: a map of a repository that you can browse, search and ask about. The logo's needle is the same magenta the app uses for cited lines, because every answer points to the lines it relied on. Before settling on Gitlas, the project was briefly called ReadTheRepo (dropped as too plain) and then GittyLens.

## 15. Groq and Gemini through their OpenAI-compatible APIs, Claude through its SDK
**Decision:** the AI model is a setting. `LLM_PROVIDER` picks whose models go first; decision 19 covers the rest of the order. Groq and Gemini share one small client (`openai_compatible.py`) that calls their OpenAI-compatible chat completions endpoints with plain `httpx`. Claude keeps the official Anthropic SDK. Every feature calls the same `LLM` interface, so none of them knows which provider answered.
**Why:** Gemini and Groq have free tiers, so the whole app can run without paying for a model. Both accept the same request shape, which makes one client of about 150 lines enough, with no extra SDKs. Free tiers are tight (Groq's allows about 8,000 tokens a minute; Gemini's allowed 20 requests a day for `gemini-3.8-flash` on 21 December 2026), so each provider declares how much code to send per request and how many requests to run at once.

## 16. Wikis shared by choice, delivered whole
**Decision:** each repository gets a wiki of up to 12 cited pages, written in the background right after indexing. It is private until its owner shares it; then it is public at `/{owner}/{name}`. The API returns the whole wiki in one compressed response with an ETag, and the app switches pages without any request.
**Why:** a link anyone can open makes a wiki useful, but a wiki that exists also shows that someone added that repository. Wikis were public at first; now the owner decides, a private wiki answers with the same 404 as a missing one, and the landing page lists only a few chosen examples. DeepWiki serves pre-rendered pages from a CDN and loads each page separately; a Gitlas wiki has at most 12 pages, each asked for 400 to 900 words, which is small enough to send at once, so changing pages needs no request after the first load (a real wiki with 7 written pages was 49,581 bytes, 15,670 compressed; see [PRODUCT_RESEARCH.md](PRODUCT_RESEARCH.md#measured-in-gitlas)). One wiki row per repository keeps the model simple. Writing it again at the same commit keeps the finished pages and writes only the missing ones, because a free tier's daily limit can stop a wiki halfway; a new commit starts over.

## 17. Mermaid for diagrams, loaded only when needed
**Decision:** wiki pages may contain one Mermaid diagram. The library is imported dynamically, so the build puts it in its own files, which load a second after a wiki with diagrams opens, or at once when a page with a diagram is shown. Diagrams are drawn with `securityLevel: "stricter"`, and text that isn't a valid diagram is shown as code.
**Why:** a diagram can show how parts connect more clearly than a paragraph, and Mermaid is plain text that a model can write. But the library is large (drawing the first flowchart downloaded 471 KB of JavaScript, 194 KB over the network), and most screens never show a diagram, so it stays out of the main bundle. The diagram text comes from the model, so the strictest setting applies: no scripts, no click handlers, relative links only. Mermaid 13 builds its SVG from an allow-list of tags and escapes all text, so the result can be inserted safely.

## 18. Sign-in with GitHub and Google, joining accounts only when the email is verified
**Decision:** "Continue with GitHub" and "Continue with Google" sit beside email and password. Both use OAuth's authorization code flow with `state` and PKCE, ask only for the account's email address, and end in the same opaque session token as a password sign-in. The provider's access token is used once and never stored. A person is recognised by their id at the provider. GitHub and Google sign-ins with the same email share one account. If a password account already has the email, sign-in stops and says so.
**Considered:** an auth library or hosted service; always joining accounts when the emails match.
**Why:** the whole flow is one redirect and two or three requests, small enough to read in one sitting ([`oauth.py`](../backend/app/oauth.py)), and the providers differ only in addresses and in how they report the user. Joining GitHub and Google is safe because both verified the address. Joining a password account would not be: Gitlas doesn't verify its address, so someone could sign up with another person's email first and then share the account when its real owner arrives.

## 19. Free models back each other up, and the code is the last resort
**Decision:** `FallbackLLM` ([`fallback.py`](../backend/app/fallback.py)) holds every free model that has a key and tries them in order: Groq's three, then Gemini's three. A failed model rests for as long as its provider asks. When none can answer, the user sees the matching code and the project's facts instead of an error. Claude never steps in unless it is chosen or has the only key.
**Considered:** waiting and retrying the same model (the first version); choosing one larger model; sending each model a prompt of its own size.
**Why:** each free model has its own limit, so six of them allow far more questions than one, and asking the next model takes about a second where waiting took up to a minute. The order comes from asking all six the same question on 22 December 2026: Groq's answered in 1 to 3 seconds, while two of Gemini's three were overloaded and the third took 36 seconds. The cost is that prompts are sized for the smallest model (10,000 characters of code), which keeps one prompt valid for all of them.

## 20. A repository is ready before its wiki and its embeddings
**Decision:** indexing ends when the code is stored and searchable by keyword. The wiki and the embeddings are separate jobs that run afterwards. GitHub is asked for the snapshot, the languages and the contributors at the same time. Wiki pages are written up to four at a time, each by a different model. Vectors of code that was embedded before are reused.
**Considered:** staying in the "indexing" state until everything is done (the first version).
**Why:** reading, splitting and parsing 215 files takes a fraction of a second. The slow parts are outside services with small free limits: in over an hour, Voyage AI's free tier embedded only 685 of 1,046 chunks. Nobody should wait for that when keyword search already answers. On 22 December 2026, pallets/flask (215 files) was ready in 3.9 seconds and its 9-page wiki was finished 40 seconds later; before, the 8 pages of another repository took about 4 minutes, one after another.

## 21. The whole app on Vercel, with the database on Neon
**Decision:** one Vercel project holds the site and the API ([`vercel.json`](../vercel.json)), on one address. The API runs as a function next to the database in Singapore. Migrations run while a new version is being built. Background jobs run after the response, within Vercel's 5-minute limit.
**Considered:** the API on Render or Railway as one server that stays on, with the site on Vercel.
**Why:** Render's free server has a tenth of a CPU: with that limit on a laptop, the first start took 136 seconds and a sign-up 11. Vercel's free plan gives each copy a full CPU and 2 GB. Sharing one address also removes CORS from the picture. The cost is that several copies of the server come and go, so nothing may live only in one copy's memory: a job counts as cut off by its age, not because a server started ([`jobs.py`](../backend/app/jobs.py)), and a wiki stops waiting for busy models a minute before the limit, leaving the missing pages for later. The request limits are the exception: each copy counts its own visitors, so with several copies running the real limits are higher.

## 22. Free for everyone, with no plans
**Decision:** every account gets the same limits, 10 repositories and 50 questions a day, set in [`config.py`](../backend/app/config.py). There is no paid plan and no pricing page.
**Considered:** a Free and a Pro plan, with credits for paid models. It was built and online for part of 25 December 2026, then removed.
**Why:** Gitlas runs on free models, so there is nothing to charge for, and plans added a table, a ledger and a page that only described features that didn't exist. The limits stay because everyone shares the same free model quotas. The migration `add_plans_and_usage` stays in the history, because deployed databases have already run it, and `drop_plans_and_usage` undoes it.

## 23. Pull requests, first issues and time travel use the import graph, not a model
**Decision:** the three pages are built from GitHub's public data and the import graph that indexing already makes. No AI model takes part.
**Considered:** asking a model to review a pull request, to choose the files of an issue, or to describe each release.
**Why:** "what could this change reach?" is a search through a graph, with one right answer that anyone can check by following the imports; a model could only guess at it. It is also free, gives the same answer every time, and leaves the 50 questions a day for questions. The cost is that the graph holds only what imports show, in Python, JavaScript, TypeScript, Java, C and C++. The pages say so, and call a reached file a lead, not a bug.

## 24. An issue's files are guessed with rules, and the guesses are measured
**Decision:** [`issue_files.py`](../backend/app/issue_files.py) looks for three clues: a file the issue names, a function or class that is defined in a file, and a word of the title that is a file's name. It gives up to three files, each with its reason. An issue without a clue is listed as not measured, never as safe.
**Considered:** a model; semantic search over the issue's text; Gitlas's own keyword search.
**Why:** a rule can say why it picked a file ("defines save_session"), and the reader needs that to judge a guess. Fixed issues make the rules measurable, because the pull request that closed an issue shows which files it was about. On 152 of them, the first guess was right 82 times and one of three was right 95 times ([EVALUATION.md](EVALUATION.md#guessing-the-files-of-an-issue)). Good enough to rank by, but wrong often, so the page calls them guesses and shows the reason.

## 25. The past is recorded on request, and only as graphs
**Decision:** Time travel reads up to seven past versions of a repository, the first time someone asks for it. Releases are preferred to dates. Only paths and imports are stored.
**Considered:** recording every repository while it is indexed; cloning the full history; a stop for every release.
**Why:** each version is a full download, which took 1.2 to 5.3 seconds for Flask and Express, and most visits don't need it. Downloads need neither `git` nor a disk, which suits a host whose servers come and go. Releases are the moments a project chose for itself, and seven of them fit under a slider. A finished version never changes, so it is recorded once and kept.

## 26. An MCP server inside the same API, opened with a key
**Decision:** AI apps reach Gitlas at `/api/mcp`, in the same FastAPI app ([`mcp_server.py`](../backend/app/mcp_server.py)). The official Python SDK speaks the protocol, without sessions. Each account has one key, sent as a Bearer header. The seven tools only read what indexing stored, and never call a model.
**Considered:** answering the JSON-RPC messages by hand; a separate program that users install; signing in through OAuth; a tool that asks Gitlas's own assistant.
**Why:** the protocol has two generations in use, and the SDK serves both from one function per tool. The address needs no installation, and the tools share the database and the ownership rule with the rest of the API. Without sessions, any copy of the server can answer any request, which Vercel needs. The app already has a model, so a second one would add waiting and use up the free quota. A key is easy to understand, and Claude Code, Cursor, VS Code and Codex all let you set one. Its cost: apps that only offer a sign-in window can't connect, because that would make Gitlas an OAuth provider, with client registration, a consent page and refresh tokens. That is the upgrade if it is needed.
