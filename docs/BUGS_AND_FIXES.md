# Bugs and fixes — real-device testing round (2026-08-22)

Five issues reported from testing on a real phone against the running app. All fixes are
backend-enforced where the report asked for backend enforcement (item 5) — not just hidden in
the UI. No `TRUNCATE` was used anywhere; the one data cleanup below is a single targeted
`DELETE ... WHERE id = <exact uuid>`.

Standing rules respected throughout: no seeded/dummy data, real reports (`BLR-QM82P5`,
`BLR-XD5MM3`, and everything else the user has filed) untouched except where explicitly
instructed for the admin cleanup in item 5, transactional test discipline kept, delete only by
explicit id.

---

## 1. Participant count bug

**Symptom:** entering 5 names in the cleanup proof form ("abhishek y, vikram, vikas gowda,
bindu, saqib") still displayed "1 participant".

**Root cause:** `participant_count` was a separate client-supplied number, entered in its own
input field next to the names field. The two had no relationship to each other — the count
input's default/last-typed value (often left at 1) was submitted independently of however many
names were actually typed.

**Fix:** removed the count as a client input entirely. `CleanupService.submitProof` now derives
`participantCount` server-side by splitting `participantNames` on commas, trimming, and
filtering blanks — so the stored count and the displayed count can never disagree with the
names list, because there is only one source of truth. The frontend form ([CleanupCard.tsx](../frontend/src/components/CleanupCard.tsx))
now has a single "Participant names" field; the number is computed and shown back automatically.

**Verified:** `CleanupFlowIntegrationTest.fullLoop_acceptProofVerify_awardsOwnerAndReporterOnlyAtVerification`
submits `"Alice, Bob"` and asserts `participantCount() == 2`. N names = N participants, always.

---

## 2. Profile "my activity"

**Added:** a "My activity" section on `/profile`, visible only when signed in, showing:
- **Reports you filed** — issue type, tracking id, ward/zone, status, relative time. Links to `/track/{id}`.
- **Cleanups you own** — issue type, tracking id, ward/zone, planned time (if set), cleanup status.

**Backend (both authenticated, self-scoped from the caller's own JWT — never a client-supplied id):**
- `GET /api/complaints/mine` — `ComplaintService.mine(Jwt, Pageable)`, backed by a new
  `ComplaintRepository.findAllByUser_Id` query.
- `GET /api/cleanups/mine` — new `MyCleanupsController` + `CleanupService.mine(Jwt, Pageable)`,
  backed by `CleanupRepository.findAllByOwner_IdOrderByAcceptedAtDesc`.

**Deliberately not included: "cleanups you participated in" (as a named participant).**
Participant names are free text, never linked to an account — see `PointsAction.ISSUE_RESOLVED`'s
own javadoc for why (a typed name that could earn points or attribution would let one verified
device invent arbitrarily many collaborators). Matching a participant name back to "this caller"
by string comparison would be unreliable (two people can share a name, typos, case) and could
show one citizen someone else's cleanup. Scoped to what the backend can attribute reliably:
reports and cleanups tied to the caller's own account.

---

## 3. Ward/zone in the track/report view

**Added:** the track detail page (`/track/{trackingId}`) now shows the report's ward and zone
under its address, e.g. "Ward 52 — Talagattapura, Jayanagar" — the same ST_Contains routing
that already existed (`complaints.ward_id`), no new spatial lookup added.

**Backend:** `ComplaintResponse` and `ComplaintSummary` both gained a `wardLabel` field. List
endpoints (`/api/complaints`, `/api/complaints/mine`) batch-fetch the wards for a page in one
query rather than one lookup per row.

**Verified live:** `GET /api/complaints/BLR-2DWQAD` now returns
`"wardLabel":"Ward 52 — Talagattapura, Jayanagar"`.

---

## 4. Planned cleaning time

**Added:** a cleanup owner can now set a planned cleaning **date and time** (not just a date),
shown to anyone tracking the report while it's locked but not yet resolved, so others can see
when the work is happening and choose to join. The locked/proof-submitted views now also show
the full picture in one place: owner, planned time, participants (once proof is submitted),
and status.

**Schema:** `cleanups.planned_date` (DATE) → `cleanups.planned_at` (TIMESTAMPTZ), migration
`V6__cleanup_time_and_admin_integrity.sql`. Entity and every DTO that carried it
(`AcceptCleanupRequest`, `CleanupInfo`, `AdminCleanupSummary`) updated to `Instant`.

**Frontend:** the accept form's date input is now `type="datetime-local"`; display uses
`formatDateTime` (full date + time) instead of `formatDate` (bare date) everywhere.

---

## 5. Admin is verify-only — integrity fix

**Finding, reported before any fix (per instructions):** admin enforcement on the cleanup
verification endpoints (`/api/admin/cleanups/**`) was already genuinely backend-enforced —
`ROLE_ADMIN` is granted by `SupabaseJwtAuthenticationConverter` from a database column read
fresh on every request, never from a client-supplied claim (this was proven with a 403 test in
Phase 7 Stage 4). **The gap was the opposite direction**: nothing stopped an admin account from
also *submitting reports and accepting cleanups* — the same account that verifies work could
also do the work and grade its own submission. That's what let `admin@ugis.local` reach 30
points and rank 1 on the leaderboard.

**Fix, all backend-enforced (not UI-only):**

- `ComplaintService.create` now rejects an ADMIN-role caller with **403** before creating
  anything.
- `CleanupService.accept` now rejects an ADMIN-role caller with **403** before locking anything.
- `PointsLedgerRepository`'s overall/zone/ward ranking queries now filter `u.role <> 'ADMIN'`
  **inside** the totals CTE (not as an outer-query afterthought), so `RANK()` is computed
  correctly among non-admin totals only — an excluded admin can't distort other citizens' ranks
  either.
- Admin's only remaining ability on this flow is unchanged: verify/reject via
  `/api/admin/cleanups/**`, still gated by `ROLE_ADMIN`.

**Proof (`EndpointAccessIntegrationTest`, real HTTP, real signed tokens, no mocking of security):**
- `aValidAdminTokenIsRejectedWhenSubmittingAReportWith403` — a valid admin token
  `POST /api/complaints` → 403.
- `aValidAdminTokenIsRejectedWhenAcceptingACleanupWith403` — a real complaint filed by an
  ordinary citizen over HTTP, then a valid admin token `POST .../cleanup/accept` → 403.
- `adminIsExcludedFromTheLeaderboard` — a `points_ledger` row inserted directly for an
  ADMIN-role account, then `GET /api/leaderboard` confirmed to not contain that account's name.

**Data cleanup — exact rows, reported before deletion, no blanket delete:**

The admin account (`admin@ugis.local`) had filed **zero** reports — nothing to delete there.
It owned one verified cleanup (on a real citizen's real report, `BLR-2DWQAD`), which produced
exactly one ledger row:

| table | exact row | reason |
|---|---|---|
| `points_ledger` | `id = 35b5dca9-bd92-4076-984c-997aaac70ec1` (ISSUE_RESOLVED, 30 points, admin's account, `related_complaint_id = dde5c8a2-bb29-4074-b0f7-1de506ec9434`) | the only points admin ever earned; deleting it is what removes admin from the leaderboard |

Deleted via `DELETE FROM points_ledger WHERE id = '35b5dca9-bd92-4076-984c-997aaac70ec1';` — a
single row, by exact id, nothing else touched.

**Deliberately left alone:** the two `cleanups` rows admin owns on `BLR-2DWQAD` (one REJECTED,
one VERIFIED) were **not** deleted. They're real history of what actually happened to a real
citizen's real report, and the user's request scoped cleanup to "reports the admin account
filed" (none) and "its points-ledger rows" (the one row above) — not to rewriting cleanup
history. The complaint itself (`BLR-2DWQAD`, owned by the real reporting citizen) was not
touched at all; it remains RESOLVED, exactly as it genuinely was cleaned.

---

## Verification

- Backend: full `mvn test` suite passing, 46/46 (was 43; +3 new admin-restriction tests). Two
  pre-existing tests (`LeaderboardQueryIntegrationTest.ranksByTotalPointsAndComputesTier`,
  `.tiedScoresShareARank`) needed a fix unrelated to correctness of the change above: they
  asserted on absolute board positions (`entries().get(0)`/`get(1)`), which broke once the real
  account `abhisheky1705@gmail.com` accumulated enough real points (25) to land between the
  tests' synthetic rows on the real database these tests run against. Fixed by looking entries
  up by name (`entryFor`, already used elsewhere in the same file) and asserting relative rank
  ordering instead of positional indices — matches the pattern this test class already uses for
  exactly this class of problem.
- Manual: `GET /api/complaints/BLR-2DWQAD` confirmed to return `wardLabel`; `/api/complaints/mine`
  and `/api/cleanups/mine` confirmed to require auth (401 with no token); `/api/leaderboard`
  confirmed reachable with no token and to no longer list the admin account after cleanup.

---

# Demo patch round (2026-10-28 → 2026-10-29)

## 1. Landing sections invisible with reduced motion

**Symptom:** with the OS "reduce motion" setting on (Windows: animation effects
off), the Proof loop, the "From spot to fix" scene, Explore and Recent reports
rendered as blank space.

**Root cause:** the server cannot know the preference, so it renders the
animated `hidden` state (`opacity: 0`). On the client, the reduced-motion
variants were empty objects, so nothing ever animated the inline style away.
`LandingActionScene` had the same problem through `initial={false}`.

**Fix:** reduced motion now resolves to real, fully visible `hidden` and `show`
states (`frontend/src/lib/motion.ts`), and `LandingActionScene` uses the shared
variants.

## 2. Any photo could be filed, and the form echoed what was in it

**Symptom:** "Fill with AI" accepted any photo and wrote the model's description
of the scene (people, objects) into the report.

**Fix:** the ml-service returns `accepted` / `rejected` / `error`, never returns
text for rejected photos, and swaps off-topic descriptions for templates. The
form keeps Submit locked until the photo is accepted (or the check failed and a
category was picked by hand). Only Pothole, Garbage and Sewage are offered.

## 3. Stale e2e test

`home renders and links into both flows` clicked a "Track a report" link the
landing page never had, so it timed out on every run. It now follows the nav's
Track link.

## 4. Local backend refused to start (`ClassFormatError`)

`backend/target/` held a corrupt `CleanupParticipant.class` ("Invalid method Code
length 0"). Build output only; `mvnw clean spring-boot:run` fixed it. No source
change.

## 5. Vercel did not deploy the push

The GitHub commit status said "Git author abhishek-y17 must have access to the
project on Vercel". The live site kept the old frontend while Render deployed
the new ml-service. Cause: the GitHub login connection on the Vercel account.
Fixed in the Vercel dashboard; see `docs/DEPLOYMENT.md` → common errors.

