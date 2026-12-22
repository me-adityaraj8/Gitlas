# Deployment

Gitlas runs on three free tiers:

| Part | Host | Config in this repository |
|---|---|---|
| Database | Supabase (Postgres with pgvector) | none: migrations run when the API starts |
| API | Render (Docker web service) | `render.yaml`, `backend/Dockerfile` |
| Frontend | Vercel (static site) | `frontend/vercel.json` |

Deploy in this order: database, API, frontend. Then go back to the API once to
tell it the frontend's address.

## 1. Database on Supabase

1. Create a project at [supabase.com](https://supabase.com). Choose a region
   near where you'll run the API, and save the database password in your
   password manager.
2. Open **Connect** and copy the **Session pooler** connection string. It
   looks like
   `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   - Use the session pooler, not the direct connection: the direct address
     is IPv6-only, and Render connects over IPv4.
   - Don't use the transaction pooler (port 6543): it breaks the prepared
     statements that psycopg uses.
3. Put your password into the URL. Gitlas switches `postgresql://` to the
   psycopg driver by itself, so the URL can be pasted as it is.

You don't need to create tables or enable pgvector by hand. The first
migration runs `CREATE EXTENSION IF NOT EXISTS vector`, and the API applies
migrations every time it starts.

## 2. API on Render

1. At [render.com](https://render.com): **New > Blueprint**, connect your
   GitHub account and choose this repository. Render reads `render.yaml` and
   proposes one web service, `gitlas-api`.
2. Fill in the environment variables it asks for:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | The Supabase session pooler URL |
   | `FRONTEND_ORIGINS` | Your Vercel URL. Put `http://localhost:5173` for now and change it in step 4 |
   | `GEMINI_API_KEY`, `GROQ_API_KEY` or `ANTHROPIC_API_KEY` | One AI model key, for answers, guides and wikis: [Gemini](https://aistudio.google.com/apikey) and [Groq](https://console.groq.com/keys) have free tiers; Claude keys come from the [Claude Console](https://platform.claude.com). Leave all three empty to turn these features off |
   | `VOYAGE_API_KEY` | A key from [Voyage AI](https://dash.voyageai.com). Leave empty for keyword search only |
   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional, for "Continue with GitHub" and "Continue with Google". Leave empty for now; step 5 fills them in |
   | `GITHUB_TOKEN` | Optional. A fine-grained token with read-only access to public repositories raises GitHub's limit from 60 to 5,000 requests an hour |

3. Create the service. Render builds `backend/Dockerfile`; on start the
   container runs `alembic upgrade head`, then the server.
4. Open `https://<your-service>.onrender.com/api/health`. You should see
   `"database": "up"`.

Other settings have working defaults (see `backend/.env.example`). Add them in
the Render dashboard to change them, for example `LLM_MODEL` to pick another
model from the same provider.

**The free instance sleeps** after 15 minutes without traffic. The next
request wakes it, which takes about a minute. An indexing job that is running
when the instance stops can't finish: on the next start it is marked failed
with a message, and **Re-index** starts it again.

## 3. Frontend on Vercel

1. At [vercel.com](https://vercel.com): **Add New > Project**, import this
   repository.
2. Set **Root Directory** to `frontend`. Vercel detects Vite: build command
   `npm run build`, output directory `dist`.
3. Add the environment variable `VITE_API_URL` with the Render URL, for
   example `https://gitlas-api.onrender.com`. It is built into the bundle,
   so changing it later needs a redeploy.
4. Deploy. `vercel.json` sends every path to `index.html`, so links like
   `/repos/3/files` work on reload.

## 4. Connect the two

In Render, set `FRONTEND_ORIGINS` to the Vercel URL, exactly as the browser
shows it, without a trailing slash (`https://gitlas.vercel.app`). To allow
more than one origin, separate them with commas. Save; Render restarts the
service.

## 5. Sign-in with GitHub and Google (optional)

Each works on its own. The sign-in page shows a button for each one you set up.

**GitHub**

1. On GitHub, open
   [Settings > Developer settings > OAuth Apps](https://github.com/settings/developers)
   and choose **New OAuth App**.
2. Set **Homepage URL** to the Vercel URL and **Redirect URI** to the same URL
   followed by `/sign-in/github`, for example
   `https://gitlas.vercel.app/sign-in/github`. Leave wildcard matching, device
   flow and token expiry off: Gitlas uses none of them.
3. Copy the client ID, generate a client secret, and put both in Render as
   `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

**Google**

1. In the [Google Cloud console](https://console.cloud.google.com/auth/overview),
   create a project and fill in the Google Auth Platform's setup: app name,
   support email, and **External** as the audience.
2. Under [Clients](https://console.cloud.google.com/auth/clients), create a
   client of type **Web application** with the redirect URI
   `https://gitlas.vercel.app/sign-in/google` (your Vercel URL).
3. Put its ID and secret in Render as `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`.
4. Under **Audience**, publish the app. Until then only the test users you list
   there can sign in.

Both send people back to the first address in `FRONTEND_ORIGINS`, so keep the
Vercel URL first. For local development, make separate apps with
`http://localhost:5173/sign-in/github` and
`http://localhost:5173/sign-in/google`, so the live site's secret stays off
your computer.

## 6. Check it works

1. Open the Vercel URL and create an account.
2. Add a small repository, such as `https://github.com/sindresorhus/ky`, and
   watch it index.
3. Search for a function name. With a Voyage AI key, try **Semantic** too.
4. Ask a question and click a citation: the cited lines should open beside
   the answer.

## Environment variables

Backend (Render, or `backend/.env` locally):

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | local Docker database | Postgres connection |
| `FRONTEND_ORIGINS` | `http://localhost:5173` | Browser origins allowed by CORS, comma-separated |
| `GITHUB_TOKEN` | empty | Higher GitHub rate limit |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | empty | A GitHub OAuth app, for "Continue with GitHub". Both are needed |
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
| `MAX_REPO_FILES` | `1500` | Files indexed per repository |
| `MAX_FILE_BYTES` | `200000` | Largest file indexed |
| `MAX_TOTAL_BYTES` | `12000000` | Total size indexed per repository |
| `MAX_REPOS_PER_USER` | `10` | |
| `MAX_QUESTIONS_PER_DAY` | `50` | Answers and guides per user per day |
| `SESSION_DAYS` | `14` | How long a sign-in lasts |
| `LOG_LEVEL` | `INFO` | |

Frontend (Vercel, or `frontend/.env.local` locally):

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_URL` | empty | The API's public URL. Leave empty locally: Vite forwards `/api` to `localhost:8000` |

## When something is wrong

| Symptom | Likely cause |
|---|---|
| The browser console shows a CORS error | `FRONTEND_ORIGINS` doesn't exactly match the Vercel URL (check `https://` and trailing slashes) |
| `/api/health` says `"database": "down"` | `DATABASE_URL` is wrong. Check the password, and that it's the session pooler URL |
| Render log: `Network is unreachable` | The direct Supabase URL was used. Switch to the session pooler |
| Render log: `password authentication failed` | The pooler user name is `postgres.<project-ref>`, not just `postgres` |
| Every page after a reload is a 404 | Vercel's root directory isn't `frontend`, so `vercel.json` isn't used |
| Requests go to the Vercel domain and fail | `VITE_API_URL` wasn't set before the build. Set it and redeploy |
| A repository shows "interrupted by a server restart" | The free instance slept or restarted mid-job. Re-index it |
| A wiki has missing pages, or answers show only code | Every free model is out of requests. Groq's limits free up within the minute or the day, and Gemini's [reset](https://ai.google.dev/gemini-api/docs/rate-limits) at midnight Pacific time; then use "Write the missing pages" in the Wiki tab. Setting both `GROQ_API_KEY` and `GEMINI_API_KEY` doubles the models available |
| Search says that search by meaning isn't ready | The vectors are still being made, or Voyage AI's limit was reached (the server log says which). Its limits are small without a payment method. Add a payment method, then raise `EMBEDDING_BATCH_TOKENS` |

Secrets live only in the Render and Vercel dashboards and in your local
`backend/.env`, which git ignores. Never commit them.
