# UGIS

Citizen-led civic issue reporting + community cleanup + gamification (Bangalore / GBA).

A citizen photographs a civic issue, submits it with a geotag, and gets a short
tracking code to follow its status. Reports land in PostGIS so they can be
mapped, clustered into hotspots, and grouped by ward/zone for prototype
tracking.

## Live links

| What | URL |
|---|---|
| Web app (Vercel) | https://ugis-civic.vercel.app (alias) · https://ugis-xi.vercel.app |
| Backend API (Render) | https://ugis-backend.onrender.com — health: https://ugis-backend.onrender.com/api/health |
| ML service (Render) | https://ugis-ml.onrender.com — health: https://ugis-ml.onrender.com/health |

Render free services sleep after about 15 minutes idle, so the first request
can take 30-60 seconds.

Supabase Auth: Site URL is `https://ugis-civic.vercel.app`; Redirect URLs contain
`https://ugis-civic.vercel.app/**` and `https://ugis-xi.vercel.app/**`.

Deployment status and settings: [docs/STATUS.md](docs/STATUS.md). Step-by-step
deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Structure

| Path | What it is |
|---|---|
| `backend/` | Spring Boot 3.5 REST API (Java 21, Maven) |
| `frontend/` | Next.js 16 mobile-first PWA (TypeScript, Tailwind) |
| `ml-service/` | FastAPI service for AI-assisted photo classification (OpenAI API, configured via `OPENAI_*` variables) |
| `docs/` | Notes and planning (local only, not tracked) |

## Stack

Next.js · Spring Boot · PostgreSQL + PostGIS · Supabase Auth · Python/FastAPI · MapLibre

Deploying (Render, Vercel, Supabase): see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Prerequisites

- **JDK 21** (Temurin recommended)
- **Node.js 22.13+** — 22.12 works but warns on some packages
- **Docker Desktop** — runs Postgres + PostGIS

## Running it

Four things, in this order. The backend and frontend each need their own
terminal, left open.

### 0. Docker Desktop

Launch it and wait for the engine to come up. Nothing else works until it has.

### 1. Database

```bash
docker compose up -d
```

Starts `postgis/postgis:16-3.4` on `localhost:5432` (db/user/password all
`ugis`). PostGIS is pre-enabled. Data persists in the `ugis-db-data` volume.
Check it with `docker ps` — `ugis-db` should read `(healthy)`.

### 2. Backend — http://localhost:8080

```bash
cd backend
./mvnw spring-boot:run      # Windows: .\mvnw.cmd spring-boot:run
```

Ready in about seven seconds. Flyway applies the schema on first start, and the
app runs with `ddl-auto=validate`, so it refuses to boot if the JPA entities
drift from the migrations.

Check it with `curl http://localhost:8080/api/wards/extent` — **not**
`/actuator/health`, which isn't on the classpath and answers nothing.

### 3. Frontend — http://localhost:3000

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

The startup banner prints a `Network:` address for opening the app from a phone
on the same Wi-Fi. Read it fresh each session — it changes with the network.

### 4. Verify the two are talking

```bash
cd frontend
npm run test:e2e            # end-to-end, real browser
cd ../backend && ./mvnw test  # backend integration tests
```

Drives a real Chromium browser against both services on desktop and mobile
viewports. Passing means the full stack is wired correctly.

> **A 500 on submit usually means the backend process died.** Next proxies
> `/api/*`, and a refused upstream connection surfaces as a generic 500 — so
> check the backend terminal before the code.

## Opening the app from another device

`next dev` blocks cross-origin requests to its own dev resources, and
"cross-origin" means any host other than the one it started on. Reaching the app
at `http://192.168.x.x:3000` without allowing that host gets you the HTML but a
blocked HMR endpoint — the page stays **server-rendered and never hydrates**,
which looks like a styling bug rather than a broken one. `next.config.ts` reads
this machine's LAN addresses from its network interfaces and passes them to
`allowedDevOrigins`, so it keeps working when you change network. Set
`DEV_ORIGINS` for anything it can't see, such as a tunnel hostname.

**Location will still not work over plain HTTP by IP.** Browsers only expose
geolocation in a secure context, and `localhost` is the sole HTTP exception —
so a phone on the same Wi-Fi gets a refusal, reported as `PERMISSION_DENIED`
even though nothing was denied. The app detects this and names the origin
instead of blaming your settings. For a phone that can actually file a report,
run `npm run dev:https` (needs an elevated terminal the first time, so `mkcert`
can install its local CA).

## How the frontend reaches the API

The browser never calls `:8080` directly. `next.config.ts` rewrites `/api/*`
and `/uploads/*` to the backend, so everything is served from one origin. That
is what lets the app work from a phone on the same Wi-Fi — an absolute
`localhost` URL would resolve to the phone itself — and it means CORS is not on
the critical path. `INTERNAL_API_URL` is the server-to-server address;
`NEXT_PUBLIC_API_BASE_URL` stays blank unless the API is on another domain.

## Navigation

Two visual languages, deliberately kept apart:

- **Filled orange** means *primary action*. Report is what the app exists for,
  so it is a filled button at every size, on every route.
- **An orange bar** means *you are here* — underlined beneath the desktop nav
  item, above the tab on the mobile bar.

Sharing one colour for both would make "the Report button is orange" and "the
current page is orange" indistinguishable, so the marker is a different
*shape* rather than a different hue. On `/report`, Report carries the bar as
well as its fill: still obviously the CTA, and now also obviously current.

The active item is derived from `usePathname()`, so it updates on client-side
navigation without a reload, and a detail route lights up its section —
`/track/BLR-XXXXXX` marks Track.

**On mobile the routes move to a bottom tab bar**, and the top bar keeps only
the logo, theme toggle, and profile. Squeezing three route links plus two
icon buttons across ~380 px means shrinking tap targets, which is the one
thing worth avoiding here: these are the app's main routes and they get used
one-handed, outdoors, often in a hurry. Every tab is 56 px tall and roughly a
third of the screen wide.

## Theme

Light and dark are defined once each via the CSS `light-dark()` function and
driven by `color-scheme`. The app follows the operating system until you touch
the toggle in the header, which then pins light or dark and remembers it. An
inline script applies the stored choice before first paint, so there is no
flash of the wrong theme.

The sun/moon swap is done in CSS off the same `prefers-color-scheme` +
`data-theme` pair as the colours, not in React — a component cannot know the
theme until after hydration, so a JS-driven icon would flash the wrong one.

## API

Base URL `http://localhost:8080` when calling the backend directly.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | liveness check |
| `POST` | `/api/complaints` | **[auth]** create a report → returns tracking ID |
| `GET` | `/api/complaints/{trackingId}` | fetch one report (case-insensitive) |
| `GET` | `/api/complaints` | list reports, paged, newest first — optional `status`, `wardId`, or `zoneKey` |
| `POST` | `/api/complaints/{trackingId}/photo` | **[auth]** attach a photo (multipart `file`) |
| `GET` | `/api/complaints/geojson` | map data as GeoJSON, optional bbox |
| `GET` | `/api/complaints/hotspots` | DBSCAN hotspots as GeoJSON |
| `GET` | `/api/complaints/nearby` | reports within a radius of a point |
| `GET` | `/api/complaints/stats` | counts by status |
| `GET` | `/api/wards/at` | the ward containing a point (`lat`, `lng`) |
| `GET` | `/api/wards/list` | all 369 wards as names and keys, no geometry |
| `GET` | `/api/geocode/reverse` | street name for a point, via Nominatim |
| `GET` | `/api/leaderboard` | standings — overall, or by `zoneKey` / `wardId` |
| `GET` | `/api/profile` | **[auth]** the caller's own account (creates it on first call, if new) |
| `POST` | `/api/complaints/{trackingId}/cleanup/accept` | **[auth]** lock a cleanup to the caller's account |
| `POST` | `/api/complaints/{trackingId}/cleanup/proof` | **[auth]** owner submits proof (multipart `file`) |
| `GET` | `/api/complaints/{trackingId}/cleanup` | the complaint's latest cleanup attempt, or 204 |
| `GET` | `/api/admin/cleanups/pending` | **[auth, admin]** proofs awaiting review |
| `POST` | `/api/admin/cleanups/{cleanupId}/verify` | **[auth, admin]** resolve the complaint, award points |
| `POST` | `/api/admin/cleanups/{cleanupId}/reject` | **[auth, admin]** reopen the complaint, no points |

**[auth]** = requires a valid Supabase-issued JWT
(`Authorization: Bearer <token>`). **[auth, admin]** = also requires the
account's `role` to be `ADMIN`. See [Authentication](#authentication) below.

`hotspots` takes `radiusMeters` (default 150 — how close two reports must be to
count as neighbours) and `minReports` (default 3 — the smallest group worth the
name). `nearby` requires `lat` and `lng` and takes `radiusMeters` (default 250).
Out-of-range values are clamped rather than rejected; missing or unparseable
ones return 400 naming the parameter.

The list endpoint's `wardId` (a ward's internal UUID) wins over `zoneKey` (a
`corporationId-zone` string, e.g. `1-Zone1` — same key the leaderboard uses)
if both are given; an unrecognised value of either simply matches nothing, an
empty page rather than an error.

Create a report (needs a bearer token — see
[Authentication](#authentication)):

```bash
curl -X POST http://localhost:8080/api/complaints \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
        "description": "Large pothole near the bus stop.",
        "issueType": "POTHOLE",
        "latitude": 12.9756,
        "longitude": 77.6068,
        "addressText": "MG Road"
      }'
```

Tracking IDs look like `BLR-CPMTG3`. The alphabet omits `I L O U 0 1` so a code
read off a phone screen can't be mistyped.

`issueType` is one of `POTHOLE`, `GARBAGE`, `SEWAGE`, `DRAINAGE`,
`FOOTPATH`, `OTHER`. `status` is `REPORTED`, `IN_PROGRESS`, or `RESOLVED`.
The API and database still accept all six, but the report form only files the
three reportable types (`POTHOLE`, `GARBAGE`, `SEWAGE`); the other three exist
only on earlier reports.

Errors return a consistent shape, with `fieldErrors` present on validation
failures:

```json
{
  "timestamp": "2026-08-01T11:08:43Z",
  "status": 400,
  "error": "Bad Request",
  "message": "Some fields need attention",
  "fieldErrors": { "description": "Description must be between 10 and 2000 characters" }
}
```

## Authentication

Login is Supabase Auth (email+password and Google in v1; phone/OTP is a
visibly-disabled "coming soon" slot, deferred to v2 — it needs a paid SMS
provider). Browsing — the map, hotspots, listing/tracking reports, the
leaderboard — never requires an account. Submitting a report, attaching its
photo, and accepting or owning a cleanup do. The frontend handles all of
this itself (`/login`, `/signup`, redirecting back to where you were); the
backend enforces it independently of the frontend.

**How verification works:** the backend is an OAuth2 resource server. It
fetches Supabase's public signing keys from `SUPABASE_JWKS_URL` and verifies
every token's signature (asymmetric RS256/ES256 — Supabase's legacy shared
HS256 secret is never used), issuer, and expiry. A local account is created
automatically the first time a given Supabase identity makes an
authenticated request — there is no separate signup call on the backend
side.

**Admin access is a role, read from the database on every request, not a
claim in the token.** There's nothing in a Supabase JWT that says "this
account is an admin" — `/api/admin/**` requires `ROLE_ADMIN`, which the
backend grants only after looking up the caller's account row. A stolen or
inspected token can't claim admin for itself; only a real database change
can. See `docs/AuthDesign.md` and `docs/PROCESS.md` (D-71–D-75) for the full
design and how it's tested.

To call a protected endpoint directly (for testing), get a token the same
way the frontend does — sign in through Supabase's password grant:

```bash
curl -X POST "$SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"email": "you@example.com", "password": "..."}'
# -> { "access_token": "...", ... } — use as: -H "Authorization: Bearer $TOKEN"
```

Every environment variable this needs, on both ends, is documented with no
real values in `docs/ENVIRONMENT.md`.

## Photo storage

Uploads currently go to local disk (`backend/uploads/`, gitignored) behind a
`PhotoStorage` interface, and are compressed to JPEG at 1600 px / q0.8 before
being written. **This is development-only** — it doesn't survive a container
rebuild and won't work across replicas. Cloudflare R2 becomes a second
implementation of that interface; no calling code changes.

## Issue types on the map

Each report is drawn as a pin whose fill carries its issue type and whose icon
repeats it. Colour is never the only channel — roughly one man in twelve cannot
separate red from green reliably, and a 6 px dot at city zoom is too small to
read a hue from anyway.

| Type | Colour | Icon |
|---|---|---|
| Pothole | red | cavity |
| Garbage | muted green | bin |
| Sewage | amber | droplet |
| Drainage | blue | waves |
| Footpath | violet | paving slabs |
| Other | slate | marker |

The palette lives in one place, `frontend/src/lib/issueStyle.ts`, shared by the
map layers and the legend so a legend entry cannot disagree with the pin it
describes.

New reports can only be Pothole, Garbage or Sewage. Drainage, Footpath and
Other stay on the map and in the filters because earlier reports use them; they
are planned to return as reportable categories (see the in-app Roadmap).

Status moved to the pin's stroke when type took over the fill — green for
resolved, blue for in progress, white for reported.

**Cluster bubbles stay neutral**, a dark or light circle carrying a count.
Tinting them by dominant type was tried and rejected: it reads as "this area is
potholes" when the dominant type may hold a bare plurality, and it puts the
type palette on the one mark that is explicitly a summary. Neutral clusters
leave colour meaning exactly one thing — the type of a single report.

## Ward boundaries

369 Greater Bengaluru Authority wards across five corporations. The table is
created by a Flyway migration; the polygons are loaded separately, because they
change on an electoral timetable rather than a deployment one:

```bash
node scripts/load-wards.mjs           # defaults to docs/wards_bengaluru_gba.geojson
```

Idempotent — it upserts on the source file's own `id2`, so running it twice
leaves 369 rows. It never writes the `officer_*` columns, so contacts entered by
hand survive a reload.

Three things about the source file are handled by the loader and are worth
knowing if you ever swap it for a newer one:

- **Coordinates are stored `[latitude, longitude]`.** GeoJSON and PostGIS both
  expect `[longitude, latitude]`, so loading it as-is puts every ward in the
  Indian Ocean and `ST_Contains` matches nothing — with no error. The loader
  applies `ST_FlipCoordinates` and prints the before/after extent so the
  correction is visible every run.
- **19 features are `GeometryCollection`s holding a Polygon *and* a
  LineString** — residue from a KML export. `ST_CollectionExtract(g, 3)` keeps
  only the polygonal parts.
- **8 polygons are invalid** in the source (self-intersections). `ST_MakeValid`
  repairs them; the loader lists which, and the repairs are area-neutral. This
  is not cosmetic — GEOS raises `TopologyException` on overlap and intersection
  tests against invalid geometry.

`ward_id` is **not unique**: numbering restarts per corporation, so ward "2" is
Aerocity in North and Kadirenahalli in South. The key is
`(corporation_id, ward_id)`.

### Boundaries on the map

| Endpoint | What |
|---|---|
| `GET /api/wards/zones/geojson` | 10 zone outlines, dissolved with `ST_Union` |
| `GET /api/wards/geojson` | 369 ward outlines |
| `GET /api/wards/extent` | bounding box, for framing the map |

The dissolve is area-exact — the zone polygons sum to the same 716.368 km² as
the wards they came from. Two zones are genuinely MultiPolygons, and
Byatarayanapura carries a 0.41 km² hole where Yelahanka's Aerocity ward is
enclosed inside it. Both are real, not dissolve artefacts.

Zones draw at every zoom; wards only past zoom 11.2, and are not even fetched
until the map approaches that — 369 outlines at city zoom is a grey mesh that
hides the reports underneath. Both are inserted *beneath the basemap's label
layers*, so they can never cover a hotspot ring or a report.

Ward outlines are dashed. That is not decoration: a solid grey hairline is
genuinely hard to tell from CARTO's grey road network. Their `line-width` is
constant on purpose — MapLibre scales `line-dasharray` by line width, so a
zoom-interpolated width resizes the dash pattern continuously and renders it as
a broken, patchy line rather than a dashed one.

The map opens with `fitBounds` on the ward extent rather than a fixed centre
and zoom, because the right zoom depends on the viewport — the same city needs
zoom 10.7 in a desktop rail-and-map layout and 9.5 on a phone. There is
deliberately no `maxBounds`: the framing is a starting point, not a fence.

Every new report is tagged with the ward containing it via `ST_Contains`. A
point outside every ward is recorded as `ward_match = 'OUTSIDE'` with a null
ward rather than rejected — the GBA area has edges, and a report just beyond one
is still a report.

## Community cleanup

A citizen locks a complaint (`ACCEPTED`), uploads proof once it's cleaned
(`PROOF_SUBMITTED`), and an admin manually verifies or rejects it. Verify
moves the complaint to `RESOLVED` and awards points in the
same transaction; reject reopens it to `REPORTED` so someone else can accept
it.

```
REPORTED --accept--> IN_PROGRESS --verify--> RESOLVED
    ^                     |
    +------reject---------+
```

**Locking requires an account — a cleanup can't be anonymous.** Unlike
browsing, there has to be someone to pay `ISSUE_RESOLVED` to, and since
Phase 7 that someone is whoever the caller's login resolves to, not a typed
name and phone number. Submitting proof re-checks the same session — there's
no re-typed phone number standing in for "is this the owner" anymore.

**Admin verification requires a real `ROLE_ADMIN` account**, enforced on the
backend on every request (see [Authentication](#authentication)) — the
`X-Admin-Key` shared secret this used to run behind is gone from the
codebase entirely. The admin page (`/admin/cleanups`) is still deliberately
not linked from the site nav; a non-admin visitor who finds it sees a plain
"not authorized" screen, since the real gate is server-side either way.

**Self-resolution is still allowed.** A citizen can accept and clean their own
report and collect both `ISSUE_RESOLVED` and `OWN_REPORT_RESOLVED`. Phase 7
gave the app real verified identity — a login, not a typed phone number — but
whether that's now strong enough to justify blocking self-resolution is a
policy question this phase didn't revisit; v1's behaviour stands unchanged.

## Points and the leaderboard

Gamification runs off a single append-only table, `points_ledger`. Every award
is a row; nothing stores a running total. Rankings are computed by SQL
aggregation on read.

**There is no Redis**, deliberately. A cached total is a second source of truth
that drifts from the events that produced it, and once it drifts nothing can
say which is right. Aggregating on read is slower and always correct, which is
the right trade at this size. Redis becomes an optimisation over this table if
the read cost is ever measured to matter.

**Corrections are new rows with negative points**, never edits or deletes. The
record of points given and then taken back is itself the audit trail.

| Action | Points | State |
|---|---|---|
| `REPORT_SUBMITTED` | +10 | **live** |
| `ISSUE_RESOLVED` | +30 | **live** — only on admin cleanup verification (Phase 5) |
| `OWN_REPORT_RESOLVED` | +5 | **live** — same trigger as `ISSUE_RESOLVED` |
| `CLEANUP_ACCEPTED` | 0 | designed, dormant, deliberately — see below |

Values are defined once, in `PointsAction`. `CLEANUP_ACCEPTED` stays dormant on
purpose even though the cleanup flow exists: the only invariant this feature
promises without a footnote is "points enter the ledger at admin verification,
and nowhere else," and a 0-point row written at accept time would still be a
ledger row written somewhere else.

**`ISSUE_RESOLVED` only ever pays a verified account, never a typed name.**
Group cleanups record participant names and count for display and
coordination, but in v1 only the locked cleanup owner earns points — splitting
the award across free-text names would let one verified device clean an issue
once and add unlimited invented names to multiply it. A formal in-app "join,"
where other users join a cleanup as verified accounts before it resolves and
each then earns the award individually, is deferred to v2, once Phase 7's auth
is solid enough to carry it (D-60).

Tiers are computed from the total: Rookie 0–49, Contributor 50–199, Guardian
200–499, Champion 500+.

**Zone and ward boards are separate aggregations, not filters.** A citizen's
score in a zone counts only the points earned from reports filed there, so
someone can top their ward and sit mid-table overall. Attribution runs ledger
row → complaint → ward → zone, keyed on `(corporation_id, zone)` — never the
bare zone code, which repeats across all five corporations.

## Database notes

Locations are `geometry(Point, 4326)` — WGS-84, the coordinate system GPS and
web maps use — with a GIST index for radius and viewport queries. A CHECK
constraint bounds coordinates to roughly Karnataka, which catches swapped
lat/lng at the database boundary.

Schema changes go in new `backend/src/main/resources/db/migration/V*.sql` files.
Never edit a migration that has already run.

## Configuration for deployment

Local dev needs no setup — every value below has a working local default
baked in (or, for the Supabase ones, simply doesn't work until you set them —
see [Authentication](#authentication)). Before deploying, override via real
environment variables (see `backend/.env.example` and
`frontend/.env.example`, which document the names but aren't auto-loaded by
Spring Boot — it reads these as OS environment variables directly, unlike
Next.js, which does load `.env.local`):

| Variable | Overrides | Local default |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | the database connection | `ugis`/`ugis`/`ugis`, matching `docker-compose.yml` |
| `CORS_ALLOWED_ORIGINS` | comma-separated origins allowed to call the API directly | every private LAN range plus localhost |
| `SUPABASE_URL`, `SUPABASE_JWKS_URL` | the Supabase project JWT verification talks to | blank — every authenticated/admin endpoint fails closed (401) until set |
| `SUPABASE_SERVICE_ROLE_KEY` | used only by `scripts/create-admin-account.mjs` to seed the admin account | blank |

Full details — purpose, where each value comes from in the Supabase
dashboard, and which ones are safe to expose to a browser — are in
`docs/ENVIRONMENT.md`, including the frontend's `NEXT_PUBLIC_*` variables.

## Routes

| Route | What it does |
|---|---|
| `/` | Landing page with live recent reports |
| `/report` | Camera capture, geolocation, and submission — requires login, redirects to `/login?next=/report` and back |
| `/report/submitted/[trackingId]` | Confirmation with the copyable code |
| `/track` | Tracking-code lookup |
| `/track/[trackingId]` | Report detail with status timeline |
| `/map` | Live map with clustering and hotspot heatmap |
| `/leaderboard` | Standings — overall, by zone, by ward |
| `/login`, `/signup` | Email+password, a Google button, and a disabled "coming soon" phone slot |
| `/profile` | The signed-in account, or a login prompt if signed out |
| `/admin/cleanups` | Manual proof verification queue — requires an admin account. Not linked from the nav — see Community cleanup above |

Tracking codes are normalised on entry — `blr-7f3k2q`, `7F3K2Q`, and
`BLR-7F3K2Q` all resolve to the same report. Malformed or unknown codes return
a real HTTP 404, not a 200 with an error page.

## Testing

```bash
cd frontend && npm run test:e2e     # 158 runs, real browser — needs SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY set
cd backend  && ./mvnw test          # 43 integration tests, real database
```

**End to end:** 79 Playwright tests across Desktop Chrome and a Pixel 7
viewport (158 runs), covering the full report → track loop with mocked
geolocation, validation, routing, 404 handling, back navigation, theme
switching, the photo picker, the map, the location picker, the leaderboard, the
mobile bottom nav's centred Report tab, and the PWA manifest — plus overflow
checks at 390 / 820 / 1440 / 1920 px and a 360 px header check. Tests fail on
any console error, page error, or failed network request, not just on missing
text. Every spec that submits a report or accepts a cleanup logs in first, as
a dedicated zero-privilege Supabase test account
(`e2e-tester@ugis.local`) that `e2e/global-setup.ts` creates (idempotently,
via the Supabase Admin API) before the suite runs — which is why running
this suite needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, same as
seeding the admin account does.

One of those end-to-end tests attaches a real fixture photo and follows it
capture → upload → compress → store → serve → display, asserting the browser
actually decoded the image the backend served (`naturalWidth > 0`), not just
that some URL got saved — the photo pipeline had no automated coverage before
it, and finding it caught a real bug (D-68 in docs/PROCESS.md): long address
text could push a report card wider than its grid track and overflow the page
at narrow widths, fixed with one `min-w-0`.

**Backend:** `@SpringBootTest` against the real database, covering points
awarding, the leaderboard SQL, the full cleanup loop (accept → proof →
admin verify/reject, points landing only on verification and only on the
owner + reporter, never on a typed participant name), the addressText
fallback chain (typed landmark → geocoded street name → ward/zone label),
JWT verification in isolation (a valid Supabase-shaped token accepted;
missing, expired, wrong-issuer, wrong-key, or tampered ones rejected), and
the full access-control matrix — every public endpoint open with no token,
every authenticated one rejecting a missing token with 401, and — the one
that matters most — a real, validly-signed **non-admin** token hitting an
admin endpoint directly gets **403**, proving the role check lives on the
backend and can't be bypassed by skipping the frontend. Most tests extend a
shared `AbstractIntegrationTest` base that wraps them in a transaction the
test framework rolls back — the fix for a real earlier incident where
verification ran directly against the dev database with no rollback and
deleted real reports. The two test classes that make real HTTP calls
(`SupabaseJwtVerificationTest`, `EndpointAccessIntegrationTest`) run on a
separate thread that rollback can't reach, so they clean up by exact
`supabase_uid` instead — never a blanket delete, and never `TRUNCATE` (a
second real incident, this one during Phase 7's own migration work, is what
made that rule explicit — see docs/PROCESS.md, D-74). The cleanup loop and
the auth access matrix were also verified live, through the real HTTP
endpoints against a real Supabase project, with throwaway data immediately
deleted afterward.

One theme test runs with **JavaScript disabled entirely**, which is the only
way to prove the sun/moon icon is chosen by CSS rather than after hydration.

The map test asks MapLibre for `isStyleLoaded()` and the count of rendered
features rather than inspecting pixels. That is deliberate: if MapLibre's web
worker fails to start, the map renders **nothing** while reporting no error and
serving tiles with HTTP 200 — a pixel check would pass a blank map.

## Status

Roadmap **Phase 1 and Phase 2 are complete**, the **Phase 6 leaderboard
foundation** is in, **Phase 5's cleanup flow shipped as v1**, and **Phase 7
(real accounts and login) shipped as v1**: schema, REST API, photo upload,
the report → track UI, the live map with clustering, type-coded pins, zone
and ward overlays, GBA ward boundaries with `ST_Contains` routing and a
ward/zone complaint filter, DBSCAN hotspot detection, a location picker with
reverse geocoding whose result now also fills in the report's address when
no landmark is typed, the community cleanup loop (accept → proof → admin
verify), the points ledger with overall / zone / ward standings, and
Supabase Auth (email+password, Google) gating report submission and cleanup
actions behind a real account, with a real `ROLE_ADMIN` check replacing the
old shared admin key. Installable as a PWA.

The app is **deployed** (Vercel frontend, Render backend and ML service, Supabase
database and Auth); see [docs/STATUS.md](docs/STATUS.md).

**Fill with AI** is the photo check on the report form. The ml-service decides
whether the photo shows a pothole, garbage or sewage issue. If it does, the
category and a one-line description of the issue are filled in (the reporter
can edit both). If it doesn't, the report cannot be submitted. If the check
itself fails, the reporter can retry or pick one of the three categories by
hand. Submit stays locked until one of those has happened.

**Redis (0.1.4)** was never installed — nothing needs it, and the leaderboard
was built on SQL deliberately (D-56).

The DBSCAN hotspot endpoints (`/api/complaints/hotspots`, `/nearby`) are built
and tested but **not shown on the map** — the overlay was pulled for now
because a hotspot marker among individual pins read as clutter rather than as a
property of the area. Clustering carries the density signal instead.

**Heatmap and hotspots are not the same thing**, and the map keeps them apart.
The heatmap is a rendering of density that changes as you zoom. A hotspot is
computed in PostGIS with `ST_ClusterDBSCAN`, has a member count and a real
extent in metres, and is the same whatever the map is doing — drawn as an amber
ring around the cluster it describes, so a cluster with no ring is just pins
that happen to be near each other.

Not built yet: service worker / offline caching, phone/OTP login (v2 — needs
a paid SMS provider), and a formal in-app "join" so a whole cleanup group can
earn points rather than just the locked owner (v2 — see Community cleanup
above).

The database ships **empty** — there is no seed data, by design. The first
report you submit is the first row. Reporting is authenticated now (Phase 7),
so the leaderboard is genuinely empty until someone logs in and files one —
not until a phone number happens to be supplied, the way it worked before.
