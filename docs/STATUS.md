# UGIS — Deployment status and live links

Last updated: 2026-10-09

## Product name

The product is named **UGIS** (letters U-G-I-S only) in the code, UI, docs and
file names (commit `9bf5576`). The GitHub repository name still carries an
older suffix (`abhishek-y17/UGIS-M3`); renaming it is optional and GitHub
redirects the old name.

## Live links

| What | URL |
|---|---|
| Web app (Vercel, alias) | https://ugis-civic.vercel.app |
| Web app (Vercel, original domain) | https://ugis-xi.vercel.app |
| Backend API (Render service `ugis-backend`) | https://ugis-backend.onrender.com — health: https://ugis-backend.onrender.com/api/health |
| ML service (Render service `ugis-ml`) | https://ugis-ml.onrender.com — health: https://ugis-ml.onrender.com/health (reports the model name) |
| Database and Auth | Supabase project `gfakqqhhxdatxzuwauhh`, session pooler, port 5432. Flyway V1–V12 are applied and their checksums match the migration files in this repository. |
| Source | https://github.com/abhishek-y17/UGIS-M3, deployed from branch `main` |

## How it fits together

- **Browser → Vercel** (Next.js, root directory `frontend`). The frontend proxies
  `/api/*` to the Render backend (`INTERNAL_API_URL`) and `/ml/*` to the ML
  service (`INTERNAL_ML_URL`). Both are build-time variables: redeploy Vercel
  after changing either.
- **Backend** (Docker, root directory `backend`, free instance) → Supabase
  Postgres through the session pooler. Login tokens are verified against the
  project's JWKS endpoint.
- **ML service** (Python, root directory `ml-service`, free instance): AI-assisted
  classification through the OpenAI API only, with the model set by
  `OPENAI_MODEL`. No other model or computer-vision code is deployed or wired
  into the app.
- Render free services sleep after about 15 minutes idle; the first request after
  that takes 30-60 seconds. Open the site once before a demo to wake the services.

## Environment variable names

Names only. Values live in the dashboards and in local, git-ignored env files,
never in the repository. The full table with notes is in
[DEPLOYMENT.md](DEPLOYMENT.md).

- **Render `ugis-ml`:** `OPENAI_API_KEY`, `OPENAI_MODEL`, `PYTHON_VERSION`
- **Render `ugis-backend`:** `DB_URL` (JDBC, session pooler), `DB_USERNAME`,
  `DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_JWKS_URL`,
  `SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE`, `CORS_ALLOWED_ORIGINS` (the
  Vercel origin or origins, no trailing slash)
- **Vercel:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `INTERNAL_API_URL`, `INTERNAL_ML_URL`
- **Supabase:** Authentication → URL Configuration lists the Vercel domains as
  Site URL (`https://ugis-civic.vercel.app`) and Redirect URLs (both
  `https://ugis-civic.vercel.app/**` and `https://ugis-xi.vercel.app/**`).
  "Confirm email" is off so the demo login works.

## Verified live (2026-10-08, in a browser)

- The web app loads; the stats endpoint through Vercel returns 300 reports; the
  ML service health check returns OK.
- The demo-citizen login works end to end: Supabase sign-up succeeds and an
  authenticated `/api/profile` call is accepted by the backend.
- An occasional single 503 on a map request while Render wakes; a retry succeeds.

Not yet verified: "Fill with AI" with a real photo, login with a real account,
and Google sign-in (the provider is not configured in Supabase).

## Known state and pending

- The database still holds the demo data copied from the earlier build (300
  reports and the accounts that go with them). It is left in place for now; a
  clean-up with an explicit list of accounts to keep is planned for the final step.
- Report photos uploaded by real users are stored on the backend's local disk,
  which a Render free instance wipes on restart. The demo reports are not
  affected because their images are static files in the frontend.
- Keep this file and [DEPLOYMENT.md](DEPLOYMENT.md) in step when a URL or setting
  changes.
