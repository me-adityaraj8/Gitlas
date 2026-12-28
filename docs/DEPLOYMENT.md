# Deployment

The live site is https://gitlas.com. Everything runs on free plans:

| Part | Host | Config in this repository |
|---|---|---|
| Frontend and API | Vercel, one project | `vercel.json`, `.vercelignore` |
| Database | Neon (Postgres with pgvector), added through Vercel | none: migrations run during each build |

`vercel.json` sends `/api/...` to FastAPI and every other path to the React
app, so both share one address. The API runs as a Vercel Function in
Singapore, next to the database.

You need the [Vercel CLI](https://vercel.com/docs/cli). Run every command from
the project's root folder.

## 1. Create the project and the database

```bash
vercel login
vercel project create gitlas-app
vercel link --project gitlas-app
vercel integration add neon --name gitlas-db --billing-plan free_v3 --meta region=sin1 --meta auth=false -e production --no-env-pull
```

The last command creates the database and gives its address to the project as
`DATABASE_URL`. You don't create tables or enable pgvector by hand: the
migrations do both.

`vercel link` may add lines to `.gitignore` and create `.env.local`. Neither is
needed here: undo the first and delete the second.

## 2. Connect the domain

`gitlas.com` is registered at [Spaceship](https://www.spaceship.com). Tell
Vercel which address is the main one, and which two only forward to it:

```bash
vercel domains add gitlas.com gitlas-app
vercel domains add www.gitlas.com gitlas-app --redirect gitlas.com --redirect-status-code 308
vercel domains add gitlas-app.vercel.app gitlas-app --redirect gitlas.com --redirect-status-code 308
```

Sign-in needs the forwarding. GitHub and Google send everyone back to one
address, and the browser keeps what it needs to finish separately for each
address. Someone who started on `www` couldn't finish on `gitlas.com`.

Then open the domain's **Advanced DNS** page at Spaceship and add the records
Vercel asks for. Gitlas has these:

| Type | Host | Value |
|---|---|---|
| `A` | `@` | `216.198.79.1` |
| `A` | `@` | `64.29.17.1` |
| `CNAME` | `www` | `e98292ec068e5472.vercel-dns-017.com` |

Spaceship warns that the second `A` record conflicts with the first. Vercel
wants both, so add it anyway. To check the records:

```bash
vercel domains verify gitlas.com
vercel domains verify www.gitlas.com
```

Vercel makes the HTTPS certificates by itself. That took one minute for
`gitlas.com` and seven for `www`; until then the browser shows a warning.

## 3. Settings

These three aren't secret. Each command asks for its value:

```bash
vercel env add FRONTEND_ORIGINS --environment production    # https://gitlas.com
vercel env add CLIENT_IP_HEADER --environment production    # X-Real-IP
vercel env add JOB_SECONDS --environment production         # 300
```

## 4. Keys

Put your Gemini, Groq, GitHub and Google keys in `backend/.env`. Your computer
and the live site share one GitHub app and one Google client. Each needs the
live site's address added.

**GitHub.** Besides sign-in, the app raises GitHub's limit from 60 to 5,000
requests an hour. Without it, adding repositories fails often: the 60 are
shared with other sites on Vercel.

1. The app belongs to the [GitlasHQ](https://github.com/GitlasHQ) organization,
   so GitHub's approval page says "Gitlas by Gitlas" and not one person's
   username. Under the organization's
   [OAuth apps](https://github.com/organizations/GitlasHQ/settings/applications),
   open the app (or register one) and choose **Add redirect URI**:
   `https://gitlas.com/sign-in/github`. Leave wildcard matching and
   device flow off.
2. Set the name to `Gitlas` and the homepage to `https://gitlas.com`.
   Upload [the logo](images/logo.png) and set the badge background to `#0a2027`.
   People see all of this when they sign in.

**Google.**

1. Under [Clients](https://console.cloud.google.com/auth/clients), open the
   client (or create one of type **Web application**) and add the redirect URI
   `https://gitlas.com/sign-in/google`.
2. Under [Audience](https://console.cloud.google.com/auth/audience), publish
   the app. Until then only the test users you list there can sign in.

Both send people back to the first address in `FRONTEND_ORIGINS`. A team would
use separate apps for the live site, so that a secret leaked from one computer
couldn't be used there.

Then give the live site its keys:

```bash
./scripts/vercel-keys.sh
```

It copies them from `backend/.env` and prints only their names. At the end it
asks Vercel which ones the live site has: all seven should say `yes`.

## 5. Deploy

See what will be uploaded first. No file whose name starts with `.env` may be
listed. The CLI doesn't follow `.gitignore`; `.vercelignore` is what keeps your
keys on your computer.

```bash
vercel deploy --dry
```

Then deploy. The build runs the migrations, and the new version goes live only
if they succeed. Repeat this after changing a setting or a key.

```bash
vercel deploy --prod
```

A change to `vercel.json` is worth trying first. This builds the new version without
moving the site to it, and prints an address that only you can open:

```bash
vercel deploy --prod --skip-domain
```

If that address works, make it live with `vercel promote <address>`.

## 6. Check it works

1. Open `https://gitlas.com/api/health`. You should see
   `"database":"up"` and `"assistant":true`.
2. Sign in and add a small repository, such as
   `https://github.com/pallets/flask`.
3. Search for a function name.
4. Ask a question and click a citation: the cited lines should open beside
   the answer.
5. Sign out and press the browser's Back button: the sign-in page should show,
   not your repositories.

Steps 1 to 4 were last run on the live site on 24 December 2026, signed in with
GitHub, with `pallets/itsdangerous` (41 files):

| Check | Result |
|---|---|
| Sign-in with GitHub | 1.2 s on the server |
| Repository ready | 4.9 s after adding it |
| Wiki | 8 of 8 pages in 15 s, although Groq and Gemini each turned a request away |
| Keyword search | 12 results in 28 ms |
| One question | answer after 2.8 s, correct against the code; its citation opened the right lines |

Step 5 was run with the same build on a local server. The site moved to
`gitlas.com` later that day. Checked again there: sign-in with GitHub, a public
wiki, both sign-in buttons after pressing Back, and forwarding from `www` and
the old address, which keeps the rest of the link.

Not checked on the live site yet: a complete sign-in with Google, and semantic
search, which is off there.

## Limits of the free plans

- **A job may run for 5 minutes.** Indexing and a wiki usually need about one.
  A wiki stops waiting for busy models a minute before the limit; **Write the
  missing pages** in the Wiki tab continues it.
- **Vercel** includes 4 hours of CPU time a month and is for personal,
  non-commercial projects.
- **Neon** includes 1 GB and pauses the database after 5 minutes without
  visitors. The next visit wakes it.

## Environment variables

Backend (Vercel, or `backend/.env` locally):

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | local Docker database | Postgres connection |
| `FRONTEND_ORIGINS` | `http://localhost:5173` | The site's address. With several, comma-separated, GitHub and Google send people back to the first; browsers may call the API from all of them (CORS) |
| `CLIENT_IP_HEADER` | empty | The header where the host puts the visitor's address, for rate limits. `X-Real-IP` on Vercel. Set it only if the host overwrites that header, or visitors could fake it |
| `JOB_SECONDS` | `0` | How long the host lets a request and its background work run. `300` on Vercel; `0` means no limit |
| `GITHUB_TOKEN` | empty | Higher GitHub rate limit, if you don't have a GitHub OAuth app |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | empty | A GitHub OAuth app, for "Continue with GitHub" and a higher GitHub rate limit. Both are needed |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | empty | A Google OAuth client, for "Continue with Google". Both are needed |
| `VOYAGE_API_KEY` | empty | Embeddings for semantic and hybrid search |
| `EMBEDDING_MODEL` | `voyage-code-4` | |
| `EMBEDDING_BATCH_TOKENS` | `8000` | Tokens per embeddings request. Raise it once Voyage AI has a payment method on file (higher rate limits) |
| `GEMINI_API_KEY` | empty | Gemini, for answers, guides and wikis (free tier available) |
| `GROQ_API_KEY` | empty | Groq, the same features (free tier available) |
| `ANTHROPIC_API_KEY` | empty | Claude, the same features |
| `LLM_PROVIDER` | empty | Whose models go first: `groq`, `gemini` or `claude`. The free ones with a key back each other up; empty means Groq, then Gemini |
| `LLM_MODEL` | provider default | The first model to try, from that provider: `openai/gpt-oss-120b`, `gemini-4-hydrogen` or `claude-opus-5-5` |
| `LLM_EFFORT` | provider default | How hard the model thinks: `low` for Gemini and Groq, `medium` for Claude |
| `WIKI_AUTO` | `true` | Write each repository's wiki as soon as it is indexed. A wiki takes one model request for its outline and one per page, so set `false` to save a small daily limit for questions |
| `MAX_REPO_FILES` | `5000` | Files indexed per repository |
| `MAX_FILE_BYTES` | `200000` | Largest file indexed |
| `MAX_TOTAL_BYTES` | `30000000` | Total size indexed per repository |
| `MAX_DOWNLOAD_SECONDS` | `120` | A repository still downloading after this is indexed in part |
| `MAX_REPOS_PER_USER` | `10` | |
| `MAX_QUESTIONS_PER_DAY` | `50` | Answers and guides per user per day |
| `SESSION_DAYS` | `14` | How long a sign-in lasts |
| `LOG_LEVEL` | `INFO` | |

Frontend (Vercel, or `frontend/.env.local` locally):

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_URL` | empty | The API's address, only if it is on another domain. Empty on Vercel, and locally, where Vite forwards `/api` to `localhost:8000` |

## When something is wrong

| Symptom | Likely cause |
|---|---|
| Sign-in with GitHub or Google reports a wrong redirect address | `FRONTEND_ORIGINS` or the redirect URI in the GitHub or Google app doesn't exactly match the site's address (check `https://` and trailing slashes) |
| Sign-in with GitHub or Google always says that the link has expired | People start on another address than the first one in `FRONTEND_ORIGINS`. Make that address forward to the main one (section 2) |
| A new domain doesn't open, or the browser warns about its certificate | A DNS record is missing or wrong, or the certificate isn't made yet. `vercel domains verify <domain>` shows the records it expects |
| A page opens without styles, or blank, seconds after a deploy | Vercel's servers don't all switch at the same moment, so a page can arrive before its files. `index.html` fetches a missing file again by itself, up to three times. Files in `/assets/` are kept by browsers for a year, but a 404 must never be: that is why `vercel.json` sets the header after `"handle": "hit"`, which runs only for files that exist |
| `/api/health` says `"database": "down"` | `DATABASE_URL` is missing or wrong. `vercel integration list` shows whether the database is connected to the project |
| The build fails at `alembic` | A migration failed, or the build had no `DATABASE_URL`. The old version stays live |
| Adding a repository says GitHub is limiting requests | `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` aren't set, or the site wasn't redeployed after adding them |
| A repository shows "interrupted by a server restart" | The job ran into the 5-minute limit. Re-index it |
| A wiki has missing pages, or answers show only code | Every free model is out of requests. Groq's limits free up within the minute or the day, and Gemini's [reset](https://ai.google.dev/gemini-api/docs/rate-limits) at midnight Pacific time; then use "Write the missing pages" in the Wiki tab. Setting both `GROQ_API_KEY` and `GEMINI_API_KEY` doubles the models available |
| Search says that search by meaning isn't ready | The vectors are still being made, or Voyage AI's limit was reached (the server log says which). Its limits are small without a payment method. Add a payment method, then raise `EMBEDDING_BATCH_TOKENS` |

Secrets live only in Vercel and in your local `backend/.env`, which git ignores. Never commit them.
