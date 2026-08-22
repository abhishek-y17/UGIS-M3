# UGIS-M³ — Authentication & Identity Design (Phase 7, v1)

**Status:** Design spec — approved decisions, ready to build. Log as decisions D-71+ in PROCESS.md.
**Service:** Supabase Auth (chosen to consolidate with the planned Supabase Postgres — auth users and app data live in one database, linked by foreign key).

---

## 1. Identity model (locked)

- **No anonymous reporting, no lightweight tier.** Every user must sign up / log in before they can report or accept a cleanup. This is a deliberate hard gate — chosen for a clean, uniform data model where every action ties to a real account. (Known tradeoff: adds friction to reporting; acceptable for this project, revisit if chasing public adoption.)
- **Existing silent phone-number `users` rows are dev data** — start fresh on the account side; do not migrate them.

## 2. Login methods

**v1 (build now — both free, both fully working):**
- **Email + password**
- **Google** (social login)

**v2 (designed-for-later slot — UI may show it as "coming soon" or disabled, but NOT wired in v1):**
- **Phone + OTP** — deferred because it requires a paid SMS provider (e.g. MSG91/Twilio for India), a sender ID, per-message cost, and OTP fraud handling. Design the auth UI so this slots in later without rework.

## 3. What is gated

| Action | Requires login? |
|---|---|
| View public map / hotspots / browse | **No** — public, open to anyone |
| Submit a report | **Yes** |
| Accept / own a cleanup | **Yes** |
| Earn points / appear on leaderboard | **Yes** (implied — only accounts have points) |
| View own profile | **Yes** |
| Admin verification view | **Yes — admin role** |

Principle: **viewing is public, doing is authenticated.**

## 4. Data model

- Every registered account carries a **Supabase UID**.
- The app's `users`/accounts table stores that UID as the identity link (unique, not null).
- All identity-bearing data — `points_ledger`, `cleanups.owner_user_id`, `complaints` reporter, profile — references the **account (via UID linkage)**, never a raw phone/email string.
- On first login, if no local account row exists for that Supabase UID, create one (the sanctioned, non-silent account creation — replaces the old silent phone-number `orElseGet(save(new User))` pattern).

## 5. Admin (migrate now, not later)

- **Replace the shared `X-Admin-Key`** with a real **admin role** on an account. Done in this phase because the account/role machinery is being built anyway — doing it now avoids a second migration.
- Admin = a role flag / role field on the account (e.g. `role = ADMIN`).
- The cleanup **admin verification view now requires an admin login**, not a shared header.
- **Seed admin account:** create one admin account during setup. Its credentials are written to a **gitignored local file** (`backend/admin-credentials.txt` or `.env.admin`), created locally, **never committed**. The password value lives only on the developer's machine — generated locally by the setup step or set by the developer — and never appears in the repo, in chat, or in any tracked file. Add the credentials file to `.gitignore`.

## 6. Integration shape (Spring Boot + Next.js + Supabase)

- **Supabase issues a JWT** on successful login (email+password or Google).
- The **Next.js frontend** holds the Supabase session (via Supabase client).
- The **Spring Boot backend verifies the Supabase-issued JWT** on every protected endpoint (report submit, cleanup accept, points, profile, admin). This JWT verification in Spring is the single most important integration piece — get the token validation (signature, issuer, expiry) right.
- Protected endpoints reject missing/invalid/expired tokens with 401; admin-only endpoints reject non-admin valid tokens with 403.
- Public endpoints (map, hotspots, browse) require no token.

## 7. Migration / cleanup of current state

- Remove the silent phone-number user creation (`ComplaintService` `findByPhone().orElseGet(save(...))`) — replaced by authenticated account creation on first login.
- Remove / retire `X-Admin-Key` gating once the admin role is live (keep briefly during transition only if needed, then delete).
- Report-submission endpoint now requires a valid JWT and attaches the report to the authenticated account.

## 8. Deferred to v2 (logged so intent is recorded)

- **Phone + OTP login** (needs SMS provider + budget).
- Any linking of past reports to accounts — **moot in v1** since anonymous reporting no longer exists.
- CV-based verification (separate ML phase).
- Revisit self-resolution anti-farming (a user resolving their own report) once verified identity is fully in place — this becomes enforceable now that every user is authenticated.

## 9. Build order (suggested, for the implementation phase)

1. Supabase project + Auth configured (email+password, Google provider) — a setup/config step (developer does the Supabase dashboard part; keys go to env vars, gitignored).
2. Backend: JWT verification filter/middleware in Spring Security; account row created/linked on first authenticated request; role field added.
3. Backend: gate the protected endpoints (report submit, cleanup accept, profile, admin) behind auth; admin endpoints behind admin role; retire `X-Admin-Key`.
4. Frontend: login / signup UI (email+password + Google button; phone slot shown as later), session handling, attach JWT to API calls.
5. Frontend: gate the report + accept actions behind login (redirect to login if not authenticated); keep map/browse public.
6. Seed admin account + gitignored credentials file.
7. Tests: authenticated vs unauthenticated access to each endpoint class; admin vs non-admin; account-created-on-first-login; existing tests updated for the new auth requirement.
8. Docs: PROCESS.md decisions, roadmap Phase 7 markers, README auth section.

---

## Open setup dependency (developer action, not code)

Supabase Auth requires a Supabase project. Two sub-decisions when building:
- **Google login** needs a Google OAuth app (client ID/secret) registered and plugged into Supabase — a free but manual dashboard step.
- Supabase keys (URL, anon key, service key, JWT secret) go into **environment variables** (extending the `.env` pattern already set up), never committed.

This is the one part that needs your hands in a dashboard, not just an agent prompt.