# UGIS-M3

Citizen-led civic issue reporting + community cleanup + gamification (Bangalore / GBA).

A citizen photographs a civic issue, submits it with a geotag, and gets a short
tracking code to follow its status. Reports land in PostGIS so they can be
mapped, clustered into hotspots, and routed to the right ward officer.

## Structure

| Path | What it is |
|---|---|
| `backend/` | Spring Boot 3.5 REST API (Java 21, Maven) |
| `frontend/` | Next.js 16 mobile-first PWA (TypeScript, Tailwind) |
| `ml-service/` | FastAPI CV/ML microservice — not yet scaffolded |
| `docs/` | Notes and planning (local only, not tracked) |

## Stack

Next.js · Spring Boot · PostgreSQL + PostGIS · Redis · Python/FastAPI · MapLibre · Cloudflare R2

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
| `POST` | `/api/complaints` | create a report → returns tracking ID |
| `GET` | `/api/complaints/{trackingId}` | fetch one report (case-insensitive) |
| `GET` | `/api/complaints` | list reports, paged, newest first — optional `status`, `wardId`, or `zoneKey` |
| `POST` | `/api/complaints/{trackingId}/photo` | attach a photo (multipart `file`) |
| `GET` | `/api/complaints/geojson` | map data as GeoJSON, optional bbox |
| `GET` | `/api/complaints/hotspots` | DBSCAN hotspots as GeoJSON |
| `GET` | `/api/complaints/nearby` | reports within a radius of a point |
| `GET` | `/api/complaints/stats` | counts by status |
| `GET` | `/api/wards/at` | the ward containing a point (`lat`, `lng`) |
| `GET` | `/api/wards/list` | all 369 wards as names and keys, no geometry |
| `GET` | `/api/geocode/reverse` | street name for a point, via Nominatim |
| `GET` | `/api/leaderboard` | standings — overall, or by `zoneKey` / `wardId` |
| `POST` | `/api/complaints/{trackingId}/cleanup/accept` | lock a cleanup to a phone-identified account |
| `POST` | `/api/complaints/{trackingId}/cleanup/proof` | owner submits proof (multipart `file` + `phone`) |
| `GET` | `/api/complaints/{trackingId}/cleanup` | the complaint's latest cleanup attempt, or 204 |
| `GET` | `/api/admin/cleanups/pending` | proofs awaiting review — requires `X-Admin-Key` |
| `POST` | `/api/admin/cleanups/{cleanupId}/verify` | resolve the complaint, award points — requires `X-Admin-Key` |
| `POST` | `/api/admin/cleanups/{cleanupId}/reject` | reopen the complaint, no points — requires `X-Admin-Key` |

`hotspots` takes `radiusMeters` (default 150 — how close two reports must be to
count as neighbours) and `minReports` (default 3 — the smallest group worth the
name). `nearby` requires `lat` and `lng` and takes `radiusMeters` (default 250).
Out-of-range values are clamped rather than rejected; missing or unparseable
ones return 400 naming the parameter.

The list endpoint's `wardId` (a ward's internal UUID) wins over `zoneKey` (a
`corporationId-zone` string, e.g. `1-Zone1` — same key the leaderboard uses)
if both are given; an unrecognised value of either simply matches nothing, an
empty page rather than an error.

Create a report:

```bash
curl -X POST http://localhost:8080/api/complaints \
  -H 'Content-Type: application/json' \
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
`STREETLIGHT`, `OTHER`. `status` is `REPORTED`, `IN_PROGRESS`, or `RESOLVED`.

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
| Street light | violet | lamp |
| Other | slate | marker |

The palette lives in one place, `frontend/src/lib/issueStyle.ts`, shared by the
map layers and the legend so a legend entry cannot disagree with the pin it
describes. When the CV service (Phase 3) starts predicting a class, its output
maps straight onto these keys.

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
is still a report. Officer contact columns exist but are empty, and nothing
auto-routes to a named officer.

## Community cleanup

A citizen locks a complaint (`ACCEPTED`), uploads proof once it's cleaned
(`PROOF_SUBMITTED`), and an admin manually verifies or rejects it — there is no
CV yet, so a human looks at the photo, and that's stated plainly rather than
simulated. Verify moves the complaint to `RESOLVED` and awards points in the
same transaction; reject reopens it to `REPORTED` so someone else can accept
it.

```
REPORTED --accept--> IN_PROGRESS --verify--> RESOLVED
    ^                     |
    +------reject---------+
```

**Locking requires a name and phone number — a cleanup can't be anonymous.**
Unlike filing a report, there has to be someone to pay `ISSUE_RESOLVED` to.
The phone is resolved against `users` the same way a reporter's is; it's this
app's only concept of "an account" until Phase 7. Submitting proof asks for
the same phone again, because there's no login to check "is this the owner"
against instead.

**Admin verification runs behind a shared key** (`X-Admin-Key`, checked
against `app.admin.key`), not a role or a login — there is no auth system yet.
It's a stopgap that stops the endpoint being reachable by accident, not real
access control, and the admin page (`/admin/cleanups`) is deliberately not
linked from the site nav.

**Self-resolution is allowed.** A citizen can accept and clean their own
report and collect both `ISSUE_RESOLVED` and `OWN_REPORT_RESOLVED`. Blocking
it would need identity strong enough to tell a genuine returning citizen apart
from someone farming both awards with a second phone number — that's a Phase 7
question, so v1 states the behaviour instead of half-fixing it.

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
| `REPORT_CONFIRMED_GENUINE` | +5 | designed, dormant — needs CV (Phase 3) |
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
certificates, but in v1 only the locked cleanup owner earns points — splitting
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

Two consequences worth stating plainly:

- **Anonymous reports earn nothing.** Points need a user, and a user only
  exists when a phone number is supplied. Most reports today are anonymous.
- **Awarding is not yet gated on the report being genuine**, because the CV
  service that would establish that is Phase 3. A fabricated report earns the
  same +10 as a real one. This is a known, temporary integrity gap — it closes
  by gating `REPORT_CONFIRMED_GENUINE` and issuing negative corrections against
  rejected submissions, both of which the ledger already supports.

## Database notes

Locations are `geometry(Point, 4326)` — WGS-84, the coordinate system GPS and
web maps use — with a GIST index for radius and viewport queries. A CHECK
constraint bounds coordinates to roughly Karnataka, which catches swapped
lat/lng at the database boundary.

Schema changes go in new `backend/src/main/resources/db/migration/V*.sql` files.
Never edit a migration that has already run.

## Configuration for deployment

Local dev needs no setup — every value below has a working local default
baked in. Before deploying, override via real environment variables (see
`backend/.env.example`, which documents the names but is not auto-loaded —
Spring Boot reads these as OS environment variables directly):

| Variable | Overrides | Local default |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | the database connection | `ugis`/`ugis`/`ugis`, matching `docker-compose.yml` |
| `ADMIN_KEY` | the `X-Admin-Key` cleanup-verification gate | `local-dev-admin-key` |
| `CORS_ALLOWED_ORIGINS` | comma-separated origins allowed to call the API directly | every private LAN range plus localhost |

`ADMIN_KEY` is a shared secret, not a login — there is no auth system yet
(Phase 7). See "Community cleanup" above.

## Routes

| Route | What it does |
|---|---|
| `/` | Landing page with live recent reports |
| `/report` | Camera capture, geolocation, and submission |
| `/report/submitted/[trackingId]` | Confirmation with the copyable code |
| `/track` | Tracking-code lookup |
| `/track/[trackingId]` | Report detail with status timeline |
| `/map` | Live map with clustering and hotspot heatmap |
| `/leaderboard` | Standings — overall, by zone, by ward |
| `/profile` | Placeholder — accounts arrive in Phase 6 |
| `/admin/cleanups` | Manual proof verification queue. Not linked from the nav — see Community cleanup above |

Tracking codes are normalised on entry — `blr-7f3k2q`, `7F3K2Q`, and
`BLR-7F3K2Q` all resolve to the same report. Malformed or unknown codes return
a real HTTP 404, not a 200 with an error page.

## Testing

```bash
cd frontend && npm run test:e2e     # 158 runs, real browser
cd backend  && ./mvnw test          # 20 integration tests, real database
```

**End to end:** 79 Playwright tests across Desktop Chrome and a Pixel 7
viewport (158 runs), covering the full report → track loop with mocked
geolocation, validation, routing, 404 handling, back navigation, theme
switching, the photo picker, the map, the location picker, the leaderboard, the
mobile bottom nav's centred Report tab, and the PWA manifest — plus overflow
checks at 390 / 820 / 1440 / 1920 px and a 360 px header check. Tests fail on
any console error, page error, or failed network request, not just on missing
text.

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
owner + reporter, never on a typed participant name), and the addressText
fallback chain (typed landmark → geocoded street name → ward/zone label).
Every test extends a shared `AbstractIntegrationTest` base that wraps it in a
transaction the test framework rolls back — the fix for a real earlier
incident where verification ran directly against the dev database with no
rollback and deleted real reports. The one test that needs to observe the
app's *own* rollback behaviour opts out explicitly rather than silently
skipping the pattern. The cleanup loop was also verified once live, through
the real HTTP endpoints with throwaway data immediately deleted afterward —
see docs/PROCESS.md.

One theme test runs with **JavaScript disabled entirely**, which is the only
way to prove the sun/moon icon is chosen by CSS rather than after hydration.

The map test asks MapLibre for `isStyleLoaded()` and the count of rendered
features rather than inspecting pixels. That is deliberate: if MapLibre's web
worker fails to start, the map renders **nothing** while reporting no error and
serving tiles with HTTP 200 — a pixel check would pass a blank map.

## Status

Roadmap **Phase 1 and Phase 2 are complete**, the **Phase 6 leaderboard
foundation** is in, and **Phase 5's cleanup flow shipped as v1**: schema, REST
API, photo upload, the report → track UI, the live map with clustering,
type-coded pins, zone and ward overlays, GBA ward boundaries with
`ST_Contains` routing and a ward/zone complaint filter, DBSCAN hotspot
detection, a location picker with reverse geocoding whose result now also
fills in the report's address when no landmark is typed, the community
cleanup loop (accept → proof → admin verify), and the points ledger with
overall / zone / ward standings — now actually earning points from resolved
cleanups, not just filed reports. Installable as a PWA.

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

Not built yet: officer contacts (the columns are there, deliberately empty),
service worker / offline caching, persisting the geocoded street name onto the
report, the CV service, real admin auth (Phase 5's admin verification runs
behind a shared key instead, not a role or login), and a formal in-app "join"
so a whole cleanup group can earn points rather than just the locked owner
(v2 — see Community cleanup above).

The database ships **empty** — there is no seed data, by design. The first
report you submit is the first row, and the leaderboard is genuinely empty
until someone files a report with a phone number.

