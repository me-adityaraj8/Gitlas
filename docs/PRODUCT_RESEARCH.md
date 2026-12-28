# Product research

Three public products shaped Gitlas: [repolens.live](https://www.repolens.live/) (repository workspace and chat), [DeepWiki](https://deepwiki.com/) (generated wikis) and [storm](https://stormxyz.vercel.app/) (dependency maps). The first two were studied on 19 December 2026 and storm on 21 December, from their public pages only. Nothing here is copied: each section records which ideas we took into our own design, which we left out, and why.

## 1. repolens.live

On 19 December 2026 we looked at [repolens.live](https://www.repolens.live/), a public product that does something close to Gitlas. This project was first called RepoLens too, and was renamed Gitlas the same day so the two can't be confused. We only looked at its public pages: the landing page, its static demo workspace, the sign-up form and the empty dashboard shell. We didn't create an account, use its API, or read its source code.

### What it offers

- **Repository workspace.** A header shows the repository name, main language, file count and stars, with a link to GitHub. Below it are a chat panel and a tabbed panel with *Docs* (a generated overview with key directories and an architecture summary), *Files*, *Architecture*, *Notes* and *Insights*.
- **Chat answers that list the files involved.** These are file names only, with no line numbers.
- **Suggested questions** in an empty chat, and a counter of questions left.
- **A command palette** opened with ⌘K, plus a sidebar: Workspace, Repositories, Analysis, History, Billing, Settings.
- **Email and password sign-up.**
- **Stated stack:** Next.js, Node.js, TypeScript, Prisma, BullMQ (a Redis job queue), pgvector, embeddings, RAG.

### What we adopt, in our own design

| Idea | How Gitlas does it |
|---|---|
| Generated repository overview | **Repository guide**: an onboarding overview written by the AI model, generated on request and saved for the indexed commit. Like answers, every claim cites `[S#]` sources that link to exact lines. |
| Architecture view | **Import graph**, built while indexing from Python, JavaScript, TypeScript, Java, C and C++ imports. It's deterministic and needs no AI. The Architecture tab draws the folders as a flowchart, with the files that connect them, and lists external packages. The file viewer shows "imports" and "imported by". |
| Insights | **Repository insights** computed while indexing: languages by files and lines, main folders, likely entry points, scripts and dependencies from `package.json` / `pyproject.toml` / `requirements.txt`, whether tests, CI, Docker and a licence exist, the largest files, and why files were skipped. |
| Files involved | A row of cited files under every answer. Each opens the code viewer at the cited lines. |
| Suggested questions | Starter questions built from the repository's own entry points and most-imported files. |
| Questions left | A "questions left today" counter from the existing daily limit. |
| ⌘K palette | Jump to a repository or file, run a code search, or ask the assistant. |
| Open on GitHub | Links point at the indexed commit and line range, not just the repository. |
| Notes | Private Markdown notes for each repository. |

### What we leave out

- **Billing and pricing.** Gitlas is free for everyone, with no paid plan (`DECISIONS.md`, 22).
- **Share links.** Publishing conversations would open a path for exposing data. Per-user isolation matters more here. (Wikis are the exception, added later: an owner can share one, see section 2.)
- **Multiple workspaces and notifications.** One user has one workspace. Indexing progress shows in the app.
- **A job queue (BullMQ or similar).** FastAPI background tasks are enough for one server. If indexing moves to separate workers, the upgrade path is a Redis-backed queue such as RQ, arq or Celery (see `DECISIONS.md`).
- **A live demo without signing in.** It would need a shared account, which can be abused. The landing page lets you explore one real repository, Flask, instead, and since section 2, anyone can read the shared wikis.

### Where we differ on purpose

- **Citations go to line ranges, not only file names.** The server checks each one, and invalid citation ids are dropped.
- **The assistant can say the evidence is insufficient.** It labels assumptions and treats repository content as untrusted data.
- **Retrieval is measured.** We report Hit Rate@K and MRR for keyword, semantic and hybrid search on a pinned repository, with results recorded from real runs.

## 2. DeepWiki

[DeepWiki](https://deepwiki.com/) writes a wiki for a public GitHub repository and serves it at the repository's own path. We looked at its landing page and one public wiki (expressjs/express) in a browser, and read the browser's own timing and network records for them. We didn't sign in, submit any form or ask its assistant anything.

### What it offers

- **A wiki per repository** at `/owner/repo`, so changing `github.com` to its domain in a repository's address opens the wiki.
- **Numbered pages in a tree** (sections and pages inside them), with the page number and a short name in each URL.
- **"Relevant source files"** listed at the top of each page.
- **Source citations**: file and line ranges that link to GitHub at a fixed commit. The page we measured had 79.
- **Mermaid diagrams**: the same page had seven.
- **"On this page"** with the page's headings, and an assistant box for follow-up questions.

### How it is fast

It is built with Next.js and served from Vercel's cache: the response headers said `x-nextjs-prerender: 1` and `x-vercel-cache: HIT`, with `cache-control: public, max-age=0, must-revalidate`. Pages are rendered to HTML ahead of time and served from that cache, so a first view doesn't wait for any rendering. Measured once on 19 December 2026, over the internet:

| Measure | Result |
|---|---|
| Time to first byte of the HTML | 70 ms |
| First contentful paint and DOMContentLoaded | 552 ms |
| Load event | 570 ms |
| HTML size | 596 KB decoded, 128 KB transferred (brotli) |
| Scripts | 111 |
| Prefetches of other pages (React Server Components) | 19 requests, 92 to 7,647 ms each |
| Changing page in the app, click to the new title | 1,103 ms |

The first view is fast because it is pre-rendered and cached. Moving between pages took longer in our test: each page's data is a separate request, and the new page appeared 1.1 seconds after the click.

### What we adopt, in our own design

| Idea | How Gitlas does it |
|---|---|
| A wiki per repository | Written in the background after indexing: one model call plans up to 12 pages and their key files, then each page is written from its own sources ([ARCHITECTURE.md](ARCHITECTURE.md#the-wiki)). |
| The GitHub path | Shared wikis live at `/owner/name`. The landing page also opens one from any pasted GitHub link, including links to a branch or a file. |
| Numbered page tree | Sections "1", "2" and pages inside them "2.1", in a list beside the page that folds away on phones. |
| Relevant source files | A folded list at the top of each page, linking to the file explorer in the app or to GitHub on the public page. |
| Citations with line ranges | `file:lines` chips inside the text. The server only keeps citations that point at sources it handed to the model. |
| Diagrams | Mermaid, drawn with `securityLevel: "stricter"` because the model writes the diagram text. |
| On this page | Built from the headings of the page as drawn. |

### Where we differ on purpose

- **One request per wiki, none per page.** The API sends the whole wiki at once (gzip, with an ETag for `304`s), so changing pages is only a route change. This suits wikis of at most 12 pages; DeepWiki's per-page loading suits much larger ones.
- **Diagrams on demand.** Mermaid is split into its own files and downloaded only when a wiki has a diagram, so other pages don't pay for it.
- **No pre-rendered HTML.** Gitlas is a single-page app, so the first view needs its JavaScript and search engines see less. Pre-rendering would need a server-side framework, which isn't worth it for this project.
- **Indexing needs an account.** Anyone can read a shared wiki, but writing one costs model calls, so only signed-in users can start it.

### Measured in Gitlas

Measured on 21 December 2026 on the development machine, with a real wiki of expressjs/express (commit 43fca52) written by `gemini-3.8-flash` on Gemini's free tier.

**Writing.** The wiki was written twice, the second time with a corrected prompt: the first had told the model to mention gaps in its sources, so one page talked about "the provided sources".

| Measure | First run | Second run | Filling in the second run |
|---|---|---|---|
| Pages written | 8 of 8 | 7 of 9; the last two hit the free tier's limit of 20 requests a day | 1 of the 2 missing; Gemini was overloaded for the other |
| Time | 147 s | 172 s | 153 s |
| Tokens | 51,390 in, 11,548 out | 46,143 in, 10,647 out | 5,197 in, 1,255 out |
| Citations that point at indexed files and valid lines | 79 of 79 | 75 of 75 | 7 of 7 (82 of 82 in the wiki now) |
| Diagrams that drew | 8 of 8 | 7 of 8; an invalid class diagram was shown as its source | 1 of 1 (8 of 9 in the wiki now) |

**Filling in.** Writing a wiki again at the same commit keeps the finished pages and writes only the missing ones. The fill-in ran at 13:47 IST, after the daily limit had reset, and sent 11 requests to Gemini. One wrote page 3. Nine got `503` because the model was "experiencing high demand", and one got `429` and was asked to wait 27 s. The backend's retries gave up on page 4, so the wiki has 8 of 9 pages until that page is written again.

Valid line numbers don't prove that the lines support the claim, so we also read several pages beside the code they cite. The claims we spot-checked held, apart from one imprecise step in a diagram. Some citations were weaker than they could be: in the second wiki, 31 of 75 point at tests and 6 at the changelog, where the code itself would often be the better source. Page 3 from the fill-in held up against all 7 of its citations; its one weak spot is a code sample taken from a test helper without saying so.

**Reading.** The second wiki, with the production build (`vite preview`) and the API running locally.

| Measure | Result |
|---|---|
| Wiki response size | 49,581 bytes, or 15,670 bytes with gzip (32%) |
| API time to first byte, 20 runs | median 6.8 ms (`200`), 3.7 ms (`304` with `If-None-Match`, empty body) |
| API requests made while changing page | 0 in 15 page changes |
| Click to the new page in the DOM | median 12.9 ms over those 15 changes (8.3 to 41.5 ms) |
| Main JavaScript bundle | 728 KB, 224 KB with gzip (695 KB and 213 KB before the wiki) |
| Mermaid, first flowchart (measured 19 December) | 35 files, 193,897 bytes transferred (471,308 decoded) |

The first class diagram loaded 9 more Mermaid files; later diagrams loaded none. The page-change times were taken in the desktop app's built-in browser, which slows its frame rate while it isn't in front, so the time to the next painted frame isn't reported. The click-to-DOM time doesn't depend on frames. These numbers are local, so they aren't comparable with DeepWiki's first-view numbers over the internet; those can be measured once Gitlas is deployed.

## 3. storm

[storm](https://stormxyz.vercel.app/) turns a public GitHub repository into a map of its JavaScript and TypeScript imports. We read its landing page and its public demo workspace; we didn't sign in or import a repository.

What we took:

| storm | In Gitlas |
|---|---|
| A workspace that groups files (pages, components, libraries) | The Map tab groups code files by role (routes and pages, components, libraries, config, tests, examples), worked out from paths alone. |
| One file read two ways: what it imports, and what imports it | Dependencies view: importers on the left, imports on the right, then the files further down the chain. |
| "Change rehearsal": which files a change could reach, direct and indirect | Impact view: every file that imports the chosen one, directly or through others, with the step it came through and the tests among them. |
| A dependency is a lead to investigate, not proof | The Impact view says the same, and that only imports Gitlas can read are counted. |
| Open the file at the analyzed revision | Read the file in the explorer, or on GitHub at the indexed commit. |
| What it reads and how it handles data, plus an FAQ | Answered under "Before you start" on the landing page. |
| Moving cards, closing groups, filtering by category, a legend | The same on our map, plus arrow keys to move a card, and fit and reset buttons. |
| An Explain tab beside the map | Explain asks our own cited assistant about the chosen file, and the conversation can be continued in Ask. |

Gitlas maps Python, Java, C and C++ as well as JavaScript and TypeScript. The whole graph comes in one request (`GET /api/repositories/{id}/graph`) and the browser follows the links, so choosing files and switching views makes no further requests.

Left out: storm's Free and Pro plans and checkout. Gitlas keeps its single repository limit per account.

On expressjs/express (commit 43fca52), the map holds 142 code files. Changing `lib/utils.js` may reach 12 of them: 7 directly and 5 further down the chain, 6 of them tests.

### Design

Our first redesign on 22 December followed storm's look too closely, so we replaced it the same day. What we kept from storm is what it does: dragging cards, closing folders, filtering by category, a legend, and asking about a file beside the map.

The look is Gitlas's own and comes from nautical charts:

- a colour for each main folder, as a political map tints countries, on the Map and Architecture tabs (`areas.ts`); file types use icons, so colour means one thing;
- a light theme of cool paper and blue-green ink, and a dark theme of plain neutral greys, where the colour comes from the folders and the code;
- one accent, chart magenta in light and blue in dark, kept out of the folder colours and always meaning "look here": the chosen file, its imports and cited lines;
- contour lines (`ContourArt.tsx`), worked out in the browser from a few made-up hills;
- the striped border of a printed chart, on the front page;
- Flask as a relief map on the front page: each file is a hill, as high as the number of files that import it, and imports are routes between them. `frontend/scripts/terrain/` draws the land once, and the page draws the routes over it;
- the question that ends the front page, drawn as islands on a sea chart: the depth of the water is the distance to the nearest letter, and the coast flows into the name of whatever repository you type;
- a logo that is a G with a compass needle for its crossbar.

The map is drawn by our own code (`mapLayout.ts`, `MapCanvas.tsx`), with no graph library and no code or images from storm.
