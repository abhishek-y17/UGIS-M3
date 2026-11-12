# UGIS — Deployment status and live links

Last updated: 2026-10-29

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
| ML service (Render service `ugis-ml`) | https://ugis-ml.onrender.com — health: https://ugis-ml.onrender.com/health (returns `{"status":"ok"}` only; the model name is no longer exposed) |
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
  classification and bounding boxes through the OpenAI API only. Model:
  `gpt-6.1-terra` (code default; `OPENAI_MODEL` overrides it, and `/health`
  shows the one in use). No other model or computer-vision code is deployed or
  wired into the app.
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

Not yet verified: login with a real account, and Google sign-in (the provider
is not configured in Supabase).

## Demo patch (2026-10-28 → 2026-10-29, commits `7e14def` … `0521416`)

What changed:

- **Three reportable categories.** The report form offers Pothole, Garbage and
  Sewage only. Drainage, Footpath and Other remain on the map, filters and
  stats because earlier reports use them; the FAQ and Roadmap list drainage and
  footpath as planned. No database, enum or migration change.
- **Fill with AI is now a gate.** The ml-service returns a `status`:
  `accepted` (one of the three, confidence ≥ `CLASSIFY_MIN_CONFIDENCE`, default
  0.45), `rejected` (anything else; no title or description is returned), or
  `error` (the photo could not be checked). Accepted descriptions that mention
  things outside the issue (people, vehicles, signs …) are replaced with a
  per-category template. The form keeps Submit locked until the photo is
  accepted, or the check failed and the reporter picked a category.
- **Visual pass.** One accent colour, warm-tinted shadows, a page backdrop (warm
  glow and a fading grid at the top of each page), a reworked landing page,
  quieter section labels, count-up stats, and a restyled Fill with AI bar.
- **Fixed:** with reduced motion turned on (for example Windows with animation
  effects off), whole landing sections stayed invisible. They now render.

Verified before the push (local stack: Next dev server, ml-service, backend
against Supabase):

- ml-service unit tests 8/8; frontend typecheck, lint and production build clean.
- Playwright on desktop Chrome and Pixel 7: 167 passed, 1 flaky (the photo-picker
  preview test, passes on retry and 8/8 on its own). Not run on purpose: the two
  tests that submit a real report, since they would write to the live database.
- Real OpenAI checks: pothole and garbage seed photos accepted with issue-only
  descriptions; the app icon and a non-civic image rejected with no text.
- No horizontal overflow on 8 routes at 360 px, 390 px and 1440 px, light and dark.
- Backend tests not run: they need a database and would write to Supabase; the
  backend code is unchanged.

Verified live after the push: the ml-service answers through
`https://ugis-civic.vercel.app/ml/classify` with the new `status` field, and the
backend answers through Vercel.

The first Vercel deployment of this push was blocked ("Git author must have
access to the project"). Cause: the GitHub login connection on the Vercel
account; fixed in the Vercel dashboard, then redeployed.

## Bounding boxes (2026-11-12, commits `b0c29a8` … `d7d65fb` and after)

What changed:

- **Fill with AI marks the issue.** The ml-service returns `detections`: one
  box per visible pothole, garbage pile or sewage overflow, as 0..1 fractions of
  the image, plus a `reason` when a check is unsuccessful (`not_supported`,
  `low_confidence`, `bad_image`, `unavailable`).
- **Result panel on the report page.** On desktop it sits beside the photo
  upload and mirrors it (same frame, same height); on phones it appears under
  the Fill with AI button. It shows the boxes with label and confidence, or
  "No supported issue detected" / "Couldn't check the photo".
- **Model.** `gpt-5.4-nano` → `gpt-6.1-terra`, reasoning `low`, image detail
  `high`. On 56 hand-labelled test photos (80 boxes) it placed 53 boxes
  correctly (IoU ≥ 0.5); the old model managed 6/33 on the first 20. Full
  comparison of 13 model settings in `ml-service/README.md`. About 2 boxes in 3
  are right: good on garbage, weaker on small, crowded potholes and on sewage.
- **Timeouts.** The OpenAI client allows 15 s to connect and 60 s per attempt
  (2 retries); the browser waits up to 90 s. A slow network no longer shows as
  a failed check.

Verified: ml-service tests 18/18; frontend typecheck, lint and production build
clean; the 12 photo-check e2e tests pass on desktop Chrome and Pixel 7 (run
without the global setup, so nothing was created in Supabase); real checks on
pothole, garbage, sewage and clean-road photos locally; live, through
`https://ugis-civic.vercel.app/ml/classify`, the response carries `detections`
and the pothole box matches the local gpt-6.1-terra result.

## Known state and pending

- The database still holds the demo data copied from the earlier build (300
  reports and the accounts that go with them). It is left in place for now; a
  clean-up with an explicit list of accounts to keep is planned for the final step.
- Report photos uploaded by real users are stored on the backend's local disk,
  which a Render free instance wipes on restart. The demo reports are not
  affected because their images are static files in the frontend.
- Keep this file and [DEPLOYMENT.md](DEPLOYMENT.md) in step when a URL or setting
  changes.
