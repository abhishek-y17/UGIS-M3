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

## Setup

### 1. Database

```bash
docker compose up -d
```

Starts `postgis/postgis:16-3.4` on `localhost:5432` (db/user/password all
`ugis`). PostGIS is pre-enabled. Data persists in the `ugis-db-data` volume.

### 2. Backend — http://localhost:8080

```bash
cd backend
./mvnw spring-boot:run      # Windows: .\mvnw.cmd spring-boot:run
```

Flyway applies the schema on first start. The app runs with
`ddl-auto=validate`, so it refuses to boot if the JPA entities drift from the
migrations.

### 3. Frontend — http://localhost:3000

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

### 4. Verify the two are talking

```bash
cd frontend
npm run test:e2e
```

Drives a real Chromium browser against both services on desktop and mobile
viewports. Passing means the full stack is wired correctly.

## How the frontend reaches the API

The browser never calls `:8080` directly. `next.config.ts` rewrites `/api/*`
and `/uploads/*` to the backend, so everything is served from one origin. That
is what lets the app work from a phone on the same Wi-Fi — an absolute
`localhost` URL would resolve to the phone itself — and it means CORS is not on
the critical path. `INTERNAL_API_URL` is the server-to-server address;
`NEXT_PUBLIC_API_BASE_URL` stays blank unless the API is on another domain.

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
| `GET` | `/api/complaints` | list reports, paged, newest first |
| `POST` | `/api/complaints/{trackingId}/photo` | attach a photo (multipart `file`) |
| `GET` | `/api/complaints/geojson` | map data as GeoJSON, optional bbox |
| `GET` | `/api/complaints/stats` | counts by status |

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

## Database notes

Locations are `geometry(Point, 4326)` — WGS-84, the coordinate system GPS and
web maps use — with a GIST index for radius and viewport queries. A CHECK
constraint bounds coordinates to roughly Karnataka, which catches swapped
lat/lng at the database boundary.

Schema changes go in new `backend/src/main/resources/db/migration/V*.sql` files.
Never edit a migration that has already run.

## Routes

| Route | What it does |
|---|---|
| `/` | Landing page with live recent reports |
| `/report` | Camera capture, geolocation, and submission |
| `/report/submitted/[trackingId]` | Confirmation with the copyable code |
| `/track` | Tracking-code lookup |
| `/track/[trackingId]` | Report detail with status timeline |
| `/map` | Live map with clustering and hotspot heatmap |
| `/profile` | Placeholder — accounts arrive in Phase 6 |

Tracking codes are normalised on entry — `blr-7f3k2q`, `7F3K2Q`, and
`BLR-7F3K2Q` all resolve to the same report. Malformed or unknown codes return
a real HTTP 404, not a 200 with an error page.

## Testing

```bash
cd frontend
npm run test:e2e
```

39 Playwright tests across Desktop Chrome and a Pixel 7 viewport (78 runs),
covering the full report → track loop with mocked geolocation, validation,
routing, 404 handling, back navigation, theme switching, the photo picker, the
map, and the PWA manifest — plus overflow checks at 390 / 820 / 1440 / 1920 px
and a 360 px header check. Tests fail on any console error, page error, or
failed network request, not just on missing text.

One theme test runs with **JavaScript disabled entirely**, which is the only
way to prove the sun/moon icon is chosen by CSS rather than after hydration.

The map test asks MapLibre for `isStyleLoaded()` and the count of rendered
features rather than inspecting pixels. That is deliberate: if MapLibre's web
worker fails to start, the map renders **nothing** while reporting no error and
serving tiles with HTTP 200 — a pixel check would pass a blank map.

## Status

Roadmap **Phase 0, Phase 1, and Phase 2.1–2.2 are complete**: schema, REST API,
photo upload, the report → track UI, and the live map with clustering and a
hotspot heatmap. Installable as a PWA.

Not built yet: ward boundaries and `ST_Contains` auto-routing (2.3, needs GBA
ward GeoJSON sourced externally), `ST_ClusterDBSCAN` hotspot detection (2.4),
service worker / offline caching, reverse geocoding for the address field, and
any way to advance a report past `REPORTED` (needs the admin side, Phase 7).

The database ships **empty** — there is no seed data, by design. The first
report you submit is the first row.
