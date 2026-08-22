-- Phase 7 — real accounts via Supabase Auth, replacing the phone-identified
-- "verified account" bar used everywhere until now (see docs/AuthDesign.md).
--
-- Dev-only phone-number rows are throwaway and were never a real identity
-- system, so they are not migrated. Truncating is safe: the app has shipped
-- no real accounts, and complaints.user_id is nullable and already null on
-- every existing row (both real reports are anonymous), so nothing that
-- exists today is touched by this.
TRUNCATE cleanups, users CASCADE;

CREATE TYPE user_role AS ENUM ('USER', 'ADMIN');

ALTER TABLE users
    DROP COLUMN phone,
    ADD COLUMN supabase_uid UUID NOT NULL,
    ADD COLUMN email        VARCHAR(320) NOT NULL,
    ADD COLUMN role         user_role NOT NULL DEFAULT 'USER';

-- One local account per Supabase identity, and email stays unique the same
-- way phone used to (Supabase itself already enforces email uniqueness on its
-- side; this is the local mirror of that guarantee).
CREATE UNIQUE INDEX idx_users_supabase_uid ON users (supabase_uid);
CREATE UNIQUE INDEX idx_users_email ON users (email);

-- cleanups.verified_by (added dormant in V4, always null until now) can
-- finally be populated — an admin account exists as of this phase. No schema
-- change needed here; see AdminCleanupController / CleanupService.
