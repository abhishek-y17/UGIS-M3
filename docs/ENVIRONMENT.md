# Environment variables

Every environment variable this project reads, what it's for, where its real
value comes from, and whether it's safe to expose to a browser. No real
values appear anywhere in this file — placeholders live in
`backend/.env.example` and `frontend/.env.example`, both committed with
blank values.

**Spring Boot does not auto-load a `.env` file.** `backend/.env` is a local
reference only — its values reach the app only if you actually export them
as real OS environment variables (or your process manager / container /
platform sets them) before running `./mvnw spring-boot:run`. Every backend
variable already has a safe local-dev default baked into
`application.properties` via the `${VAR:default}` placeholder syntax, so a
plain `./mvnw spring-boot:run` with nothing exported still boots.

**Next.js does auto-load `.env.local`** (via `next dev` / `next build`) —
that's the one difference between the two apps' env handling in this repo.

---

## Backend (`backend/.env.example`)

| Variable | Purpose | Source | Public or secret |
|---|---|---|---|
| `DB_URL` | JDBC URL for the Postgres/PostGIS database. | Your deployment's database host; defaults to the local `docker-compose.yml` container (`jdbc:postgresql://localhost:5433/ugis`). | Not secret by itself, but treat non-local values as sensitive (reveals infrastructure). |
| `DB_USERNAME` | Database role Spring connects as. | Same as above; local default `ugis`. | Secret in any real deployment. |
| `DB_PASSWORD` | Password for `DB_USERNAME`. | Same as above; local default `ugis` (a known, local-only placeholder — never reused for a real deployment). | **Secret.** |
| `CORS_ALLOWED_ORIGINS` | Comma-separated origin patterns allowed to call the API directly (dev/LAN convenience — the frontend's own same-origin proxy means most deployments need this unset). | You choose it; default covers common local/LAN ranges. | Not secret. |
| `SUPABASE_URL` | The Supabase project's base URL. Used to build the issuer (`<url>/auth/v1`) every login-issued JWT must match. | Supabase dashboard → Project Settings → API → Project URL. | Public — this is meant to be visible; it's also `NEXT_PUBLIC_SUPABASE_URL` on the frontend. |
| `SUPABASE_JWKS_URL` | Where the backend fetches Supabase's public signing keys to verify JWTs (asymmetric RS256/ES256 — never a shared secret). | `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` — Supabase's standard JWKS path for every project, not a separately-issued value. | Public — it serves public keys by definition. |
| `SUPABASE_SERVICE_ROLE_KEY` | A master key that bypasses all of Supabase's access rules. Used only by `scripts/create-admin-account.mjs` to create the seed admin account via Supabase's Admin API — the running backend itself never reads this. | Supabase dashboard → Project Settings → API → Project API keys → `service_role` (sometimes shown as the "secret" key). | **Secret. Backend/script-only — never the frontend, never committed.** A leaked service_role key is a full account-database compromise. |

## Frontend (`frontend/.env.example`)

| Variable | Purpose | Source | Public or secret |
|---|---|---|---|
| `INTERNAL_API_URL` | Where the Next.js *server* reaches the Spring Boot API for its own server-to-server calls (SSR data fetching, the `/api` and `/uploads` rewrite proxy). | Your deployment; defaults to `http://localhost:8080`. | Not secret — never sent to the browser regardless (no `NEXT_PUBLIC_` prefix). |
| `NEXT_PUBLIC_API_BASE_URL` | Override for when the API is served from a different origin than the frontend. Leave blank in normal dev/deployment — the browser calls same-origin and `next.config.ts` proxies to `INTERNAL_API_URL`. | You choose it, only if needed. | Public (name says so) — not sensitive either way. |
| `NEXT_PUBLIC_SUPABASE_URL` | Same project URL as the backend's `SUPABASE_URL`, read by the browser-side Supabase client. | Supabase dashboard → Project Settings → API → Project URL. | Public. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The `anon`/public API key — what lets the browser talk to Supabase Auth directly (sign up, log in, OAuth) under Supabase's own row-level-security rules. | Supabase dashboard → Project Settings → API → Project API keys → `anon` (sometimes shown as the "publishable" key). | **Public by Supabase's own design** — it's meant to ship in client bundles. It is not the `service_role` key and grants nothing beyond what Supabase's RLS policies allow. |
| `DEV_ORIGINS` | Extra LAN/tunnel hostnames `next dev` should treat as allowed origins, beyond what it auto-detects from your network interfaces (see `next.config.ts`). | You choose it; only needed for a hostname the auto-detection can't see (e.g. a tunnel). | Not secret. |

## Local dev scripts (not read by either app at runtime)

These are read only by one-off Node scripts under `scripts/`, run manually
by a developer — never by `mvnw spring-boot:run` or `next dev`.

| Variable | Used by | Purpose |
|---|---|---|
| `ADMIN_EMAIL` | `scripts/create-admin-account.mjs` | Overrides the default seed-admin email (`admin@ugis.local`). |
| `DEMO_API` | `scripts/demo-data.mjs` | Overrides which backend the demo-data script targets (defaults to `http://localhost:8080`). |
| `UGIS_DB_CONTAINER` | `scripts/load-wards.mjs` | Overrides the Docker container name the ward-boundary loader shells out to (defaults to `spotix-db`). |

---

## Supabase dashboard cheat sheet

For a fresh Supabase project, everything above comes from one place:
**Project Settings → API**, which lists the project URL and its API keys
side by side. The two keys look superficially similar (both long JWTs) —
the `anon`/public one is safe in a browser bundle, the `service_role`/secret
one is not. If your Supabase project shows newer "publishable" /
"secret" key naming instead of "anon" / "service_role", they map the same
way: publishable → `NEXT_PUBLIC_SUPABASE_ANON_KEY`, secret →
`SUPABASE_SERVICE_ROLE_KEY`.

Google login additionally needs a Google OAuth app registered and connected
under **Authentication → Providers → Google** — a manual dashboard step,
not an environment variable (see `docs/AuthDesign.md`).
