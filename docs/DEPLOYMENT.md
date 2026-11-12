# UGIS — Deployment guide

UGIS - final year project. Three things get deployed, plus the existing
Supabase project:

| Piece | Where | What it is |
|---|---|---|
| `ugis-ml` | Render (native Python) | FastAPI service, AI-assisted photo classification (`/classify`) |
| `ugis-backend` | Render (Docker) | Spring Boot API (`/api/...`) |
| `ugis` | Vercel | Next.js frontend |
| Supabase `gfakqqhhxdatxzuwauhh` | Supabase | Postgres + PostGIS database and Auth (already set up) |

Everything below was written from the code in this repository. Nothing in this
file contains a real key or password: every value is either a variable **name**
or a `<placeholder>` you fill in from your own accounts.

## 0. How the pieces talk (read this once)

```
Browser ──► Vercel (Next.js)  ──/api/*──►  ugis-backend (Render)  ──►  Supabase Postgres
                              ──/uploads/*─►  ugis-backend
                              ──/ml/*─────►  ugis-ml (Render)  ──►  OpenAI API
Browser ──► Supabase Auth directly (login, signup, Google)
ugis-backend ──► Supabase JWKS URL (to verify login tokens)
```

Three facts that follow from the code and decide which variable goes where:

1. **The backend never calls the ml-service.** Only the frontend does, through
   the `/ml/*` rewrite in `frontend/next.config.ts`. So the ML URL is set on
   **Vercel** (`INTERNAL_ML_URL`), not on the backend.
2. **The browser only ever talks to the Vercel domain** for the API
   (`/api/*`, `/uploads/*`, `/ml/*` are proxied by Vercel). That is why CORS is
   normally not exercised. `CORS_ALLOWED_ORIGINS` is still set (step 2b) so
   that a direct call from the Vercel origin is also allowed.
3. **`INTERNAL_API_URL` and `INTERNAL_ML_URL` are read when Vercel builds the
   app** (they are baked into the rewrite rules). If you change either one, you
   must **redeploy** the frontend, not just save the variable.

### Environment variable names, by service

**ugis-ml** (`ml-service/app/main.py`)

| Variable | Required | Notes |
|---|---|---|
| `OPENAI_API_KEY` | yes | From your OpenAI account. Server-side only. |
| `OPENAI_MODEL` | no | Defaults to `gpt-6.1-terra` in the code (it also draws the bounding boxes). Other optional tuning variables: see `ml-service/README.md`. |
| `PYTHON_VERSION` | recommended | `3.12.8`, matching `ml-service/.python-version`. Read by Render, not by the code. |
| `PORT` | automatic | Render injects it; the start command uses it. |

**ugis-backend** (`backend/src/main/resources/application.properties`)

| Variable | Required | Notes |
|---|---|---|
| `DB_URL` | yes | JDBC URL of the Supabase **session pooler** (step 2b). |
| `DB_USERNAME` | yes | `postgres.<project-ref>` |
| `DB_PASSWORD` | yes | Your Supabase database password. |
| `SUPABASE_URL` | yes | `https://<project-ref>.supabase.co`, no trailing slash. Used to check the token issuer. |
| `SUPABASE_JWKS_URL` | yes | `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` |
| `CORS_ALLOWED_ORIGINS` | recommended | `https://ugis-xi.vercel.app,https://ugis-civic.vercel.app` — the exact Vercel origins, no trailing slash, comma-separated. If unset, a localhost/LAN default is used. |
| `SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE` | recommended | `5`. Not defined in this repo: it is Spring Boot's standard override for the connection-pool size. The default is 10, which is too close to the session pooler's 15-client limit. |
| `PORT` | automatic | Render injects it; `application.properties` maps it to `server.port`. |

There is **no ML URL variable** on the backend, and **`SUPABASE_SERVICE_ROLE_KEY`
is not read by the backend**. It is used only by the local script
`scripts/create-admin-account.mjs`. Do **not** put it on Render: it bypasses all
Supabase security and the running service does not need it.

**Frontend on Vercel** (`frontend/next.config.ts`, `frontend/src/lib/*.ts`)

| Variable | Required | Notes |
|---|---|---|
| `INTERNAL_API_URL` | yes | `https://ugis-backend.onrender.com` — the `ugis-backend` Render URL, no trailing slash. Build-time. |
| `INTERNAL_ML_URL` | yes | `https://ugis-ml.onrender.com` — the `ugis-ml` Render URL, no trailing slash. Build-time. |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Same value as the backend `SUPABASE_URL`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | The `anon` / publishable key. Safe in the browser. |
| `NEXT_PUBLIC_API_BASE_URL` | no | **Leave unset.** Setting it makes the browser call the backend directly and bypass the proxy. |
| `NEXT_PUBLIC_DEMO_EMAIL`, `NEXT_PUBLIC_DEMO_PASSWORD` | no | Fallback shared demo account only. Leave unset. |
| `DEV_ORIGINS` | no | Local development only. Do not set on Vercel. |

## 1. Before you start

- Code is on GitHub: `abhishek-y17/UGIS-M3`, branch `main`.
- Have these open in other tabs: your Supabase project (`gfakqqhhxdatxzuwauhh`),
  your OpenAI API keys page, Render, Vercel.
- Known limitation: the backend stores report photos on its **local disk**
  (`app.storage.directory=./uploads`). On a Render free instance that disk is
  wiped on every redeploy and every time the instance restarts, so photos
  uploaded by real users will disappear. The demo reports are not affected,
  because their images are static files in the frontend (`/seed/...`).
- Known limitation: the database currently holds demo data (300 reports) and
  demo accounts. The first deploy will show them.

## 2. Create the services

### 2a. Render service `ugis-ml`

1. Render dashboard → **New +** → **Web Service** → connect the GitHub repo
   `abhishek-y17/UGIS-M3`.
2. **Name:** `ugis-ml`
3. **Branch:** `main`
4. **Language / Runtime:** Python 3 (native, not Docker).
5. **Root Directory:** `ml-service`
6. **Build Command:** `pip install -r requirements.txt`
7. **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
8. **Instance Type:** Free.
9. **Advanced → Health Check Path:** `/health`
10. **Environment Variables** (Add Environment Variable, one per row):
    - `OPENAI_API_KEY` — create it at https://platform.openai.com/api-keys in
      your OpenAI account, paste it here. Never put it in Git.
    - `PYTHON_VERSION` — `3.12.8`
    - `OPENAI_MODEL` — optional; leave out to use `gpt-6.1-terra`. If it is set to an older model, the boxes will be much less accurate.
11. **Create Web Service.** Wait for "Live".
12. The service URL is `https://ugis-ml.onrender.com`. You need it in 2c.
13. Open `https://ugis-ml.onrender.com/health`. Healthy: `{"status":"ok","model":"gpt-6.1-terra"}`. The `model` value is the one in use; if it is an older model, fix `OPENAI_MODEL`.

### 2b. Render service `ugis-backend`

1. Render → **New +** → **Web Service** → same repo.
2. **Name:** `ugis-backend`
3. **Branch:** `main`
4. **Language / Runtime:** Docker.
5. **Root Directory:** `backend`
6. **Dockerfile Path:** `./Dockerfile`  (the file is `backend/Dockerfile`).
   If the build fails with "Dockerfile not found", clear Root Directory and use
   Dockerfile Path `./backend/Dockerfile` with Docker Build Context Directory
   `./backend` instead. The Dockerfile itself expects `backend/` as its build
   context.
7. **Instance Type:** Free.
8. **Advanced → Health Check Path:** `/api/health`
9. **Environment Variables:**
    - `DB_URL` — in Supabase: **Project Settings → Database → Connection
      string → Session pooler**. Take the host from there and write it as a JDBC
      URL on **port 5432**:
      `jdbc:postgresql://<pooler-host>:5432/postgres?sslmode=require`
      Use the **Session pooler** (port 5432), not the Transaction pooler
      (port 6543) and not the "direct" host.
    - `DB_USERNAME` — `postgres.<project-ref>` (for this project
      `postgres.gfakqqhhxdatxzuwauhh`). The part after the dot is required.
    - `DB_PASSWORD` — your Supabase database password (Project Settings →
      Database → reset it there if you do not have it).
    - `SUPABASE_URL` — `https://gfakqqhhxdatxzuwauhh.supabase.co`
    - `SUPABASE_JWKS_URL` —
      `https://gfakqqhhxdatxzuwauhh.supabase.co/auth/v1/.well-known/jwks.json`
    - `SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE` — `5`
    - `CORS_ALLOWED_ORIGINS` — leave for step 4; it needs the Vercel URL that
      does not exist yet. Then it is `https://ugis-xi.vercel.app`, no
      trailing slash.
    - Do **not** add `SUPABASE_SERVICE_ROLE_KEY` or any ML URL here.
10. **Create Web Service.** The first build takes several minutes (Maven).
11. On first start Flyway checks the database. The Supabase database is
    already at version 12, so the log should say
    `Successfully validated 12 migrations` and
    `Schema "public" is up to date. No migration necessary.` Nothing is changed
    in the database.
12. The service URL is `https://ugis-backend.onrender.com`.
13. Open `https://ugis-backend.onrender.com/api/health`. Healthy:
    `{"status":"UP","service":"ugis-backend","timestamp":"..."}`.

### 2c. Vercel project `ugis`

1. Vercel dashboard → **Add New… → Project** → **Import** the GitHub repo
   `abhishek-y17/UGIS-M3`.
2. **Project Name:** `ugis`
3. **Framework Preset:** Next.js
4. **Root Directory:** `frontend` (click Edit, choose the `frontend` folder).
5. Leave Build Command, Output Directory and Install Command on their defaults.
   (`npm run build` first runs `prebuild`, which copies the map worker and the
   image library into `public/`; no extra setup.)
6. **Environment Variables** — add each for **Production** and **Preview**:
    - `INTERNAL_API_URL` — `https://ugis-backend.onrender.com` (from 2b)
    - `INTERNAL_ML_URL` — `https://ugis-ml.onrender.com` (from 2a)
    - `NEXT_PUBLIC_SUPABASE_URL` — `https://gfakqqhhxdatxzuwauhh.supabase.co`
    - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase → **Project Settings → API**
      → the `anon` / publishable key. Not the `service_role` key.
    - Do **not** set `NEXT_PUBLIC_API_BASE_URL`.
7. **Deploy.** The production domain is `https://ugis-xi.vercel.app`.
8. **Production Branch.** Settings → Git → Production Branch must be `main`
   (in newer dashboards: Settings → Environments → Production → Branch
   Tracking). Every push to `main` then redeploys the site.
9. Vercel Hobby note: a Hobby deployment is blocked if the commit's author is
   not a GitHub account connected to your Vercel account. The commits on this
   branch are authored by `abhishek-y17`, and that GitHub account is already
   connected to Vercel, so this is fine. A commit from any other author (or a
   different e-mail not linked to that GitHub account) would be blocked.

### 2d. Supabase (project `gfakqqhhxdatxzuwauhh`)

Do this once the Vercel domains are known (`https://ugis-civic.vercel.app` is the
main address; `https://ugis-xi.vercel.app` is the original domain).

1. **Authentication → URL Configuration**
   - **Site URL:** `https://ugis-civic.vercel.app`
   - **Redirect URLs:** `https://ugis-civic.vercel.app/**` and
     `https://ugis-xi.vercel.app/**`, and, for local work,
     `http://localhost:3000/**`.
   Without this, login redirects and Google sign-in return to the wrong place.
2. **Authentication → Providers → Email → Confirm email.** The "Continue as
   demo citizen" button creates a throwaway account with a made-up address
   (`demo_<random>@ugis.app`) and signs it in at once. If **Confirm email is
   ON**, that sign-in fails with "Email not confirmed" and the button shows an
   error. Turn it **OFF** if you want the demo button to work. Real
   email-and-password signups are affected the same way.
3. **Google sign-in (optional).** Only if you want the "Continue with Google"
   button to work: **Authentication → Providers → Google**, enable it, and paste
   the Client ID and Secret from a Google Cloud OAuth client. In that Google
   client, add the redirect URI shown on the Supabase Google page (shape
   `https://gfakqqhhxdatxzuwauhh.supabase.co/auth/v1/callback`). Google
   sign-in is configured entirely in Supabase, not in this code; if you skip it,
   the button shows Supabase's error message when clicked and everything else
   works.

## 3. Order of operations and checklist

Do these in this order. Tick them off.

1. [ ] **ugis-ml** deployed → `/health` returns `status: ok` → URL `https://ugis-ml.onrender.com`.
2. [ ] **ugis-backend** deployed (without CORS yet) → `/api/health` returns `UP` → URL `https://ugis-backend.onrender.com`.
3. [ ] **Vercel `ugis`** deployed with `INTERNAL_API_URL`, `INTERNAL_ML_URL`, Supabase variables → URL `https://ugis-xi.vercel.app`.
4. [ ] Vercel **Production Branch** is `main`; redeploy.
5. [ ] Backend variable **`CORS_ALLOWED_ORIGINS`** = `https://ugis-xi.vercel.app,https://ugis-civic.vercel.app` → save → Render redeploys the backend.
6. [ ] Supabase **Site URL** is `https://ugis-civic.vercel.app`; **Redirect URLs** contain `https://ugis-civic.vercel.app/**` and `https://ugis-xi.vercel.app/**`.
7. [ ] Supabase **Confirm email** OFF (if you want the demo button).
8. [ ] Section 5 verification passes.
9. [ ] Render services → Branch is `main`.

## 4. Sleeping services

Render free services sleep after about 15 minutes idle; the first request after that takes 30-60 seconds. Open the site once before a demo to wake the services.

## 5. How to verify


| Open | Healthy response |
|---|---|
| `https://ugis-ml.onrender.com/health` | `{"status":"ok","model":"gpt-6.1-terra"}` |
| `https://ugis-backend.onrender.com/api/health` | `{"status":"UP","service":"ugis-backend","timestamp":"…"}` |
| `https://ugis-backend.onrender.com/api/complaints/stats` | JSON with `total`, `reported`, `inProgress`, `resolved` (300 total on the current data) |
| `https://ugis-xi.vercel.app/api/health` | The same `UP` JSON as the backend. This proves the Vercel → backend proxy works. |
| `https://ugis-xi.vercel.app/ml/health` | The same `status: ok` JSON as the ml-service. This proves the Vercel → ml proxy works. |
| `https://ugis-xi.vercel.app/` | Home page titled "UGIS — Report civic issues in Bengaluru" |
| `https://ugis-xi.vercel.app/map` | Map with report pins and a non-zero report count |
| `https://ugis-xi.vercel.app/login` | Log in form with email, Google and phone buttons |

Then, logged in: **Report** → add a photo of a pothole, garbage or sewage →
**Fill with AI** fills the category and description. A photo of anything else
shows "This photo doesn't show a pothole, garbage or sewage issue" and Submit
stays locked.

If a request is slow the first time, that is the free instances waking up; try
again after a minute.

### What the common errors mean

- **Browser console shows a CORS error.** The browser is calling the backend
  directly instead of through Vercel. Check that `NEXT_PUBLIC_API_BASE_URL` is
  **not** set on Vercel (then redeploy). If you do call the backend directly,
  `CORS_ALLOWED_ORIGINS` must contain the exact origin
  (`https://ugis-xi.vercel.app`, no trailing slash, scheme included) and the
  backend must have redeployed since you changed it.
- **`401` on login-only actions (report, cleanup, profile).** Either you are
  not logged in, or the backend cannot verify the token. Check on Render that
  `SUPABASE_URL` and `SUPABASE_JWKS_URL` are set, spelled exactly as in step 2b,
  and belong to the same Supabase project as the Vercel
  `NEXT_PUBLIC_SUPABASE_URL`. If `SUPABASE_URL` is blank the backend rejects
  every login-only request with 401.
- **`401` on `/api/health` or the map.** It should not happen: those are public.
  Open the Render log for the backend.
- **`502`, `503` or `504` from Vercel or Render right after a quiet period.**
  The free instance is asleep and still waking. Wait 30–60 seconds and reload.
  If it persists, open the service's **Logs** on Render. Check that the backend
  is not stuck failing to reach the database.
- **Backend log: `max clients reached` / `MaxClientsInSessionMode`.** The
  Supabase session pooler allows 15 clients in total. Make sure
  `SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE` is `5`, that only one backend is
  connected (stop any local backend using the same database), and then restart
  the Render service.
- **Backend log: `Tenant or user not found`.** `DB_USERNAME` is wrong. It must
  be `postgres.<project-ref>`, not just `postgres`.
- **Backend log: `password authentication failed`.** `DB_PASSWORD` is wrong.
- **"Fill with AI" says "Couldn't check the photo".**
  The ml-service returned `status: error`, usually because it could not reach OpenAI. On the `ugis-ml` Render logs look for
  `OpenAI classification failed`. Usual causes: `OPENAI_API_KEY` missing or
  wrong, no credit on the OpenAI account, or `OPENAI_MODEL` set to a model your
  account cannot use.
- **Report photos disappear after a while.** The Render disk limitation in
  section 1.
- **Build fails on Vercel after changing `INTERNAL_API_URL` / `INTERNAL_ML_URL`
  but the old URL is still used.** These are build-time values; redeploy.
- **Vercel blocks a deployment: "Git author … must have access to the project
  on Vercel".** The push reached GitHub but Vercel did not build it, so the live
  site keeps the previous frontend while Render already runs the new backend and
  ml-service. Reconnect the GitHub login on the Vercel account (Account
  Settings → Authentication), then redeploy `main`. Check with
  `gh api repos/abhishek-y17/UGIS-M3/commits/<sha>/statuses`.

## 6. Local development reminder

Nothing here changes local work: `docker compose up -d` starts the local
database on port 5432, and `README.md` has the run steps. Do not point a local
backend at the Supabase session pooler while the Render backend is running; the
two together can exhaust the 15-client limit.
