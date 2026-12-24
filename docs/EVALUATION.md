# Evaluation

How well does Gitlas find the code that answers a question, and how often does it
guess the right file for an issue? This page explains how both are measured and
records the results of real runs. Nothing here is estimated: every number comes from
a run of `app/evaluation.py` or `app/evaluation_issues.py`, and the raw output is saved in
`backend/eval/results/`.

## Finding the code that answers a question

### What is measured

**The question set** is `backend/eval/questions.json`: 26 questions about
[expressjs/express](https://github.com/expressjs/express). For each question it
lists the files that contain the answer. They were checked by searching the
indexed files for the code that implements each feature (for example,
`res.redirect = function` appears only in `lib/response.js`).

**Retrieval metrics.** Search returns ranked chunks. These are collapsed into
ranked files (each file keeps its best position). Then, for each question, we
note the rank of the first relevant file.

| Metric | Meaning |
|---|---|
| Hit@K | Share of questions where a relevant file is in the top K files |
| MRR | Mean reciprocal rank: the average of 1 / rank of the first relevant file (0 if none was found). 1.0 means the right file always came first |
| p50 / p95 latency | Median and 95th-percentile search time, measured inside the server process |

**Answer metrics** (with `--answers`, which asks the configured AI model every question):

| Metric | Meaning |
|---|---|
| Answers citing a relevant file | Share of answers with at least one citation into a relevant file |
| Citation precision | Share of all citations that point into a relevant file |
| Insufficient-evidence rate | Share of answers that ended with "Evidence: insufficient" |
| Latency, tokens | Time per answer and average input/output tokens |

Answer relevance (is the answer actually right?) needs a person to judge it.
The answers are saved in the results file for that review.

### How to run it

The repository must be indexed in your local database first (add
`https://github.com/expressjs/express` in the app). Then, from `backend/`:

```bash
uv run python -m app.evaluation
```

```bash
uv run python -m app.evaluation --answers
```

The first command makes no AI calls. The second asks the AI model 26 questions,
which counts against that provider's limits. Semantic and hybrid rows run only when
`VOYAGE_API_KEY` is set and the repository was indexed with embeddings;
otherwise they are reported as skipped.

### Results

#### Run 2: keyword retrieval, 22 December 2026

- Same repository, commit, questions and machine as run 1
- Raw output: `backend/eval/results/2026-12-22-135447-expressjs-express.json`

| Mode | Hit@1 | Hit@3 | Hit@5 | Hit@10 | MRR | p50 | p95 |
|---|---|---|---|---|---|---|---|
| Keyword | 0.77 | 0.88 | 0.92 | 1.00 | 0.836 | 68.3 ms | 106.9 ms |

Three changes to keyword search since run 1:

- A changelog scores half, because run 1 showed `History.md` outranking the code.
- The best 400 candidates are ranked, not the first 400 in file order. This is
  what made search slower.
- "dependency" and "dependencies" find each other, and questions about tests
  prefer test files.

#### Run 1: keyword retrieval, 19 December 2026

- Repository: expressjs/express at commit `43fca52`
- 176 files indexed, 726 chunks, no embeddings (no embeddings key was set)
- Postgres 17 + pgvector in Docker on a laptop
- Raw output: `backend/eval/results/2026-12-19-074959-expressjs-express.json`

| Mode | Hit@1 | Hit@3 | Hit@5 | Hit@10 | MRR | p50 | p95 |
|---|---|---|---|---|---|---|---|
| Keyword | 0.65 | 0.85 | 0.92 | 1.00 | 0.771 | 35.1 ms | 65.4 ms |
| Semantic | not run: no embeddings key | | | | | | |
| Hybrid | not run: no embeddings key | | | | | | |
| Answers | not run: no AI model key on this machine yet | | | | | | |

Rank of the first relevant file for each question (keyword search):

| Question | Relevant files | Rank | Top result |
|---|---|---|---|
| Where is res.redirect implemented? | `lib/response.js` | 1 | `lib/response.js` |
| How does Express add the X-Powered-By header to responses? | `lib/application.js` | 2 | `History.md` |
| How are view templates looked up on disk before rendering? | `lib/view.js` | 1 | `lib/view.js` |
| How does app.render render a template with locals? | `lib/application.js`, `lib/view.js` | 1 | `lib/application.js` |
| How is the client IP address determined when the app runs behind a proxy? | `lib/request.js`, `lib/utils.js` | 1 | `lib/request.js` |
| How does res.json turn an object into the response body? | `lib/response.js` | 1 | `lib/response.js` |
| Where is the express() application factory defined? | `lib/express.js` | 5 | `test/req.get.js` |
| How does Express send a file from disk as the response? | `lib/response.js` | 1 | `lib/response.js` |
| How is the query string parser chosen from the app settings? | `lib/utils.js`, `lib/application.js` | 1 | `lib/application.js` |
| What does app.listen do to start an HTTP server? | `lib/application.js` | 1 | `lib/application.js` |
| How does content negotiation pick a response format from the Accept header? | `lib/response.js`, `lib/request.js` | 1 | `lib/response.js` |
| How can a handler check which content types the client accepts? | `lib/request.js` | 4 | `History.md` |
| How are cookies set on the response, including signed cookies? | `lib/response.js` | 2 | `History.md` |
| How is the trust proxy setting turned into a function? | `lib/utils.js`, `lib/application.js` | 1 | `lib/application.js` |
| How do you register a custom template engine? | `lib/application.js` | 1 | `lib/application.js` |
| Where is the request hostname worked out from the Host header? | `lib/request.js` | 3 | `test/req.hostname.js` |
| How does res.attachment set the Content-Disposition header? | `lib/response.js` | 1 | `lib/response.js` |
| Where does the package export the Router? | `lib/express.js` | 1 | `lib/express.js` |
| How are invalid HTTP status codes rejected? | `lib/response.js` | 2 | `History.md` |
| What handles errors that reach the end of the middleware stack? | `lib/application.js` | 6 | `examples/error/index.js` |
| What default settings does a new application start with? | `lib/application.js` | 1 | `lib/application.js` |
| How is the ETag for a response body generated? | `lib/utils.js`, `lib/response.js` | 1 | `lib/response.js` |
| How does the authentication example restrict pages to logged-in users? | `examples/auth/index.js` | 1 | `examples/auth/index.js` |
| How does the MVC example load its controllers? | `examples/mvc/lib/boot.js` | 10 | `examples/README.md` |
| How does a request decide whether the client's cached copy is still fresh? | `lib/request.js` | 2 | `History.md` |
| How does res.download make the browser save a file? | `lib/response.js` | 1 | `lib/response.js` |

#### What the keyword run shows

- When a question uses the same words as the code (`res.redirect`, `app.listen`),
  keyword search puts the right file first.
- Most misses have the same cause: `History.md`, the project's changelog,
  mentions nearly every feature by name, so it often ranks above the
  implementation. Test files named after a feature (`test/req.hostname.js`) do
  the same.
- Questions phrased in everyday words rank worst. "Error handling at the end of
  the stack" lives in code that says `finalhandler`, and "load its controllers"
  lives in code that says `readdirSync`. Matching on meaning rather than shared
  words is what semantic search is for. The next run, with embeddings, will show
  whether hybrid search fixes these.

### Limitations

- 26 questions about one JavaScript repository, written by the developer of
  Gitlas. It is a regression check, not a benchmark.
- Relevance is judged per file: any relevant file counts as a hit, even if the
  answer is in one function of a long file.
- Latency is measured on one laptop. It doesn't include network time between
  the browser and the server.

## Guessing the files of an issue

The First issues page guesses which files an issue is about from its words
(`app/issue_files.py`). Fixed issues show how good those guesses are, because GitHub knows
which pull request closed each one, and so which files had to change.

### What is measured

For each repository, the latest 100 issues closed by a merged pull request are
fetched. The files are guessed from the issue's title and text alone, as on the page, and
compared with the code files that the fix changed. Issues fixed only in documents or tests
are left out.

```bash
uv run python -m app.evaluation_issues pallets/flask
```

It needs the repository in your local database and GitHub's command line tool, `gh`, signed
in. It makes no AI calls.

### Results, 25 December 2026

| Repository | Issues | First guess right | One of three right | No guess |
|---|---|---|---|---|
| pallets/flask | 55 | 27 | 31 | 11 |
| expressjs/express | 18 | 14 | 14 | 0 |
| DietrichGebert/ponytail | 53 | 32 | 39 | 5 |
| HKUDS/Vibe-Trading | 26 | 9 | 11 | 9 |
| **All** | **152** | **82 (54%)** | **95 (63%)** | **25 (16%)** |

- The rules were written while looking at issues of Flask and Express. The other two were
  measured afterwards, with nothing changed. The first guess was right for 41 of 73
  issues in the first pair and 41 of 79 in the second, so the rules carry over to
  repositories they weren't written for.
- Vibe-Trading does worst, partly because only 987 of its 3,979 files are in the local index.
  For 75 of its 79 issues that changed code, some of that code isn't there to be found.
- With no clue there is no guess. The page lists those issues last, as not measured.

### Limitations

- The index is newer than the fixes. A function that a fix added can be found by its name, which
  isn't possible for an open issue.
- One right file is enough to count, even if the fix changed several.
- Closed issues of four repositories may not be like the open beginner issues of another.
