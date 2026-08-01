# Civic Issue Reporting App — Complete Build Roadmap

**Project:** Citizen-led civic issue reporting + community cleanup + gamification (Bangalore / GBA)
**Approach:** Database → Backend API → Frontend, built as thin vertical slices, one phase fully working before the next.

---

## Final Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | Next.js + TypeScript + Tailwind (PWA) | Mobile-first, installable, native camera + geolocation |
| Backend | Java + **Spring Boot** | Scalable, industry-standard, strong PostGIS support via Hibernate Spatial |
| Database | **PostgreSQL + PostGIS** | One DB for normal data *and* all GIS/hotspot work |
| Cache / Leaderboard / Queue | **Redis** | Sorted sets = perfect leaderboards; also caching + job queue |
| ML / CV | Python + **FastAPI** (separate microservice) | Python only for models; Java calls it over HTTP |
| Photo storage | Cloudflare R2 | No egress fees, cheap for students |
| Maps | MapLibre GL + CARTO/OSM tiles | Free, same as NammaPothole reference |
| Auth | Spring Security + JWT (phone/OTP later) | Standard, self-contained |

---

## Golden Rules Before You Start

1. **Vertical slices, not horizontal layers.** Build one feature end-to-end (DB → API → UI) before starting the next. A working thin slice beats half of everything.
2. **Git from commit one.** One repo, feature branches. Commit small and often.
3. **Learn by building the real thing** — no throwaway tutorials once you start Phase 1.
4. Don't touch CV, leaderboard, or BBMP integration until the core report→track loop works.

---

# PHASE 0 — Foundations & Setup

> Goal: everything installed, empty projects running, "hello world" from each layer.

### 0.1 — Environment setup
- 0.1.1 Install JDK 21 (LTS), verify `java -version`
- 0.1.2 Install Node.js 20 LTS + npm, verify
- 0.1.3 Install PostgreSQL 16 + PostGIS extension locally (or use Docker)
- 0.1.4 Install Redis locally (or Docker)
- 0.1.5 Install Docker Desktop (you'll containerize later)
- 0.1.6 Install IntelliJ IDEA (Java) + VS Code (frontend)
- 0.1.7 Install Postman or Bruno (API testing)

### 0.2 — Repo & version control
- 0.2.1 Create GitHub repo, add `.gitignore` for Java + Node
- 0.2.2 Decide structure: monorepo folders `/backend`, `/frontend`, `/ml-service`
- 0.2.3 Write a README with the stack + setup steps

### 0.3 — Empty projects boot
- 0.3.1 Generate Spring Boot project (start.spring.io): deps = Spring Web, Spring Data JPA, PostgreSQL Driver, Validation, Lombok
- 0.3.2 Generate Next.js app with TypeScript + Tailwind
- 0.3.3 Confirm Spring Boot runs on `:8080`, Next.js on `:3000`
- 0.3.4 Make one test endpoint (`GET /api/health`) and fetch it from the frontend — proves they talk

✅ **Phase 0 done when:** both apps run, frontend successfully calls backend health endpoint.

---

# PHASE 1 — Core Report → Track Loop (the heart)

> Goal: a user submits a photo + geotag + description, gets a tracking ID, and can check status. This is your MVP. Nothing else matters until this works.

## 1.1 — Database first (data model)

- 1.1.1 Learn PostGIS basics: what a `geometry(Point, 4326)` column is, what SRID 4326 (lat/lng) means
- 1.1.2 Enable PostGIS: `CREATE EXTENSION postgis;`
- 1.1.3 Design & create `users` table (id, name, phone, created_at)
- 1.1.4 Design & create `complaints` table:
  - id (UUID), tracking_id (short readable code), user_id (FK)
  - description, issue_type (enum placeholder for now), status (enum: REPORTED/IN_PROGRESS/RESOLVED)
  - **location `geometry(Point,4326)`**, address_text
  - created_at, updated_at
- 1.1.5 Design & create `complaint_photos` table (id, complaint_id FK, photo_url, created_at)
- 1.1.6 Add spatial index: `CREATE INDEX ... USING GIST (location);`
- 1.1.7 Insert a few rows by hand in SQL to test spatial queries (e.g. find points within 1km)

## 1.2 — Backend API (Spring Boot + JPA)

- 1.2.1 Add Hibernate Spatial dependency; configure PostGIS dialect
- 1.2.2 Create JPA entities: `User`, `Complaint` (with `Point` field), `ComplaintPhoto`
- 1.2.3 Create repositories (Spring Data JPA)
- 1.2.4 DTOs + validation for the create-complaint request
- 1.2.5 `POST /api/complaints` — accepts description + lat/lng + address, generates tracking_id, saves, returns it
- 1.2.6 `GET /api/complaints/{trackingId}` — returns status + details
- 1.2.7 `GET /api/complaints` — list all (for the map later), returns lat/lng too
- 1.2.8 Test every endpoint in Postman
- 1.2.9 Add global error handling + sensible HTTP status codes

## 1.3 — Photo upload

- 1.3.1 Set up Cloudflare R2 bucket + credentials
- 1.3.2 Backend: image compression on upload (Java `Thumbnailator` or similar) before storing
- 1.3.3 `POST /api/complaints/{id}/photo` — uploads to R2, saves URL row
- 1.3.4 (Alternative for speed: presigned upload URL so the phone uploads straight to R2) — decide and note
- 1.3.5 Test the full create-complaint-with-photo flow in Postman

## 1.4 — Frontend: reporting flow

- 1.4.1 Learn Next.js app-router basics + how to call your API (fetch/axios)
- 1.4.2 Build "Report an Issue" screen (mirror the NammaPothole "Report a Pothole" button UX)
- 1.4.3 Camera capture: `<input type="file" accept="image/*" capture="environment">`
- 1.4.4 Get geolocation: browser `navigator.geolocation` → lat/lng
- 1.4.5 Description + auto-filled address field
- 1.4.6 Submit → show the returned **tracking ID** clearly (copyable)
- 1.4.7 Handle loading + error states so submit feels instant

## 1.5 — Frontend: tracking flow

- 1.5.1 "Track my complaint" screen — input tracking ID
- 1.5.2 Fetch + display status + photo + details
- 1.5.3 Basic status timeline UI (Reported → In Progress → Resolved)

## 1.6 — Make it a PWA + mobile polish

- 1.6.1 Add PWA manifest + service worker (installable on phone)
- 1.6.2 Mobile-first responsive layout pass
- 1.6.3 Test on your actual phone over local network

✅ **Phase 1 done when:** on your phone, you photograph an issue, submit it, get a tracking ID, and check its status. **This is a demoable MVP.**

---

# PHASE 2 — Map & Hotspots (GIS core)

> Goal: reproduce the NammaPothole-style map — markers, clusters, red hotspots — and auto-assign issues to wards.

## 2.1 — Map on the frontend
- 2.1.1 Integrate MapLibre GL + CARTO dark basemap
- 2.1.2 Center on Bangalore, load all complaints as markers from your API
- 2.1.3 Click a marker → popup with photo + status + tracking link

## 2.2 — Clustering & heatmap
- 2.2.1 Add `supercluster` for the numbered circle clusters
- 2.2.2 Add MapLibre heatmap layer for the red hotspot glow
- 2.2.3 Zoom-to-cluster on click (like the reference)

## 2.3 — Ward boundaries + auto-routing (PostGIS power)
- 2.3.1 Source GBA/BBMP ward boundary GeoJSON (Karnataka open data / OSM)
- 2.3.2 Create `wards` table with `geometry(Polygon/MultiPolygon,4326)` + officer contact fields
- 2.3.3 Load the GeoJSON into PostGIS
- 2.3.4 On complaint create: `ST_Contains` to find the ward → store ward_id automatically
- 2.3.5 Endpoint: complaints filtered by ward/zone

## 2.4 — Hotspot detection (backend)
- 2.4.1 Learn `ST_DWithin` and `ST_ClusterDBSCAN`
- 2.4.2 Query: cluster complaints within radius → identify hotspots
- 2.4.3 Expose hotspot data to the map

✅ **Phase 2 done when:** the map shows live clustered hotspots and every new complaint auto-tags its ward.

---

# PHASE 3 — CV / ML Service (Python)

> Goal: classify the issue type and flag fake/misused uploads.

## 3.1 — Service skeleton
- 3.1.1 FastAPI project in `/ml-service`, `POST /classify` accepting an image
- 3.1.2 Return dummy JSON first (type + confidence + is_authentic) to wire up integration
- 3.1.3 Java backend calls this service over HTTP after photo upload (async via queue later)

## 3.2 — Classification model
- 3.2.1 Gather/label a dataset: pothole, garbage, sewage, drainage (start small)
- 3.2.2 Fine-tune a pretrained model (EfficientNet/ResNet, or YOLOv8 for detection)
- 3.2.3 Evaluate accuracy; iterate
- 3.2.4 Serve real predictions from `/classify`
- 3.2.5 Store predicted issue_type back on the complaint

## 3.3 — Fraud / authenticity check
- 3.3.1 Define the misuse cases (staged trash, unrelated photos, points farming)
- 3.3.2 Start with confidence thresholds + duplicate-image detection (perceptual hashing)
- 3.3.3 Flag low-confidence / suspicious for manual admin review
- 3.3.4 (Later) train a dedicated authenticity classifier

✅ **Phase 3 done when:** uploads are auto-classified and suspicious ones get flagged.

---

# PHASE 4 — Priority Engine

> Goal: rank issues by urgency. Start as a scoring function, not ML.

- 4.1 Define score inputs: hotspot density (from PostGIS), issue severity, duplicate-report count nearby, time-open
- 4.2 Implement scoring in the backend
- 4.3 Recompute periodically via a scheduled job (Spring `@Scheduled` or queue worker)
- 4.4 Mark high-priority tasks; surface them on the map + admin UI

---

# PHASE 5 — Community Cleanup Flow

> Goal: citizens/NGOs/students accept an issue, clean it, upload proof.

- 5.1 `cleanups` table (complaint_id, resolver_user_id, proof_photo_url, status)
- 5.2 "Accept task" flow on the map (individual or group)
- 5.3 Upload proof photo → status moves toward RESOLVED
- 5.4 Proof photo runs through CV service (verify it's actually cleaned)
- 5.5 Admin/auto verification step

---

# PHASE 6 — Leaderboard & Gamification (Redis)

> Goal: points, ranks, sharing. You correctly flagged this as later-priority.

- 6.1 `points_ledger` table (user, action, points, timestamp) — source of truth
- 6.2 Redis sorted sets: one per zone, one per district, one global
- 6.3 Award points on report + verified cleanup events
- 6.4 Leaderboard endpoints (zone / district / overall)
- 6.5 Frontend leaderboard screens + user profile with score & history
- 6.6 Shareable achievement card (image export) for social posting

---

# PHASE 7 — BBMP / GBA Admin Side

> Goal: auto-forward complaints to authorities + a separate admin UI.

- 7.1 Roles: `CITIZEN` vs `ADMIN` (Spring Security)
- 7.2 Auto-forward new complaints to the correct ward officer (email/API) using ward_id from Phase 2
- 7.3 Separate admin dashboard: queue, filters, status updates, flagged-fraud review
- 7.4 Admin can change complaint status → reflects on citizen tracking

---

# PHASE 8 — Hardening & Deployment

- 8.1 Dockerize all three services + docker-compose for local
- 8.2 Env config / secrets management
- 8.3 Deploy: Frontend → Vercel; Backend → Railway/Render; ML → Railway/Modal (GPU on demand); DB → Supabase/Neon (managed Postgres+PostGIS); Redis → managed
- 8.4 Basic monitoring + logging
- 8.5 Load-test the report flow

---

# PHASE 9 (Optional / Last Priority)

- 9.1 College social-work assignment mode
- 9.2 Certificate generation on completed cleanups
- 9.3 WhatsApp reporting entry point (like NammaPothole)

---

## Suggested Learning Order (since you want to learn + build)

1. **SQL + PostGIS** (Phase 1.1, 2.3) — the foundation everything sits on
2. **Spring Boot + JPA + REST** (Phase 1.2) — your backend core skill
3. **Next.js + calling APIs** (Phase 1.4) — the frontend core skill
4. **MapLibre + spatial queries** (Phase 2) — the "wow" feature
5. **Python/FastAPI + CV** (Phase 3) — the ML piece
6. **Redis** (Phase 6) — leaderboards

## What to Build for Your Demo / Submission
Phases 1–2 fully working = an impressive, defensible project on their own (report → track → live GIS hotspot map with ward auto-routing). Phases 3–6 are what make it stand out. Don't over-scope; a working Phase 1–3 beats a broken Phase 1–9.
