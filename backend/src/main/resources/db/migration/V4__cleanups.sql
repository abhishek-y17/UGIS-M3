-- Phase 5 — community cleanups, v1.
--
-- One verified account (the "owner") locks a complaint, uploads proof once the
-- work is done, and an admin manually verifies or rejects it — there is no CV
-- yet, so a human looks at the photo. See CleanupService and PointsAction for
-- the exploit this schema exists to close: points can only ever reach a row in
-- `users`, never a name typed into a form.

CREATE TYPE cleanup_status AS ENUM (
    'ACCEPTED',
    'PROOF_SUBMITTED',
    'VERIFIED',
    'REJECTED'
);

CREATE TABLE cleanups (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    complaint_id        UUID NOT NULL REFERENCES complaints (id) ON DELETE CASCADE,

    -- The verified account that locked this cleanup. NOT NULL and CASCADE,
    -- unlike complaints.user_id: an anonymous report is a legitimate report
    -- with no one to credit, but a cleanup with no owner is meaningless — it
    -- exists to answer "who is doing this", and there is no accept flow that
    -- can produce one without an identified account (see CleanupService).
    owner_user_id       UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,

    status              cleanup_status NOT NULL DEFAULT 'ACCEPTED',

    -- Owner's stated intent, shown to other citizens so they know work is
    -- already planned. Display only — nothing in v1 acts on this date.
    planned_date        DATE,

    proof_photo_url     TEXT,

    -- Free text, deliberately not a link to `users`. Anyone typed in here is
    -- recorded for display and certificates only — see the partial index
    -- below and PointsAction.ISSUE_RESOLVED for why they cannot be paid.
    participant_names   TEXT,
    participant_count   INTEGER,

    accepted_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    submitted_at        TIMESTAMPTZ,
    verified_at         TIMESTAMPTZ,

    -- Nullable and always null in v1: there is no admin account to reference
    -- yet, only a shared key that gates the endpoint (see AdminKeyInterceptor).
    -- The column exists now so a real admin identity (Phase 7) can populate it
    -- later without a migration — the same "designed but dormant" shape used
    -- throughout points_ledger.
    verified_by         UUID REFERENCES users (id) ON DELETE SET NULL,

    CONSTRAINT cleanups_participant_count_nonneg
        CHECK (participant_count IS NULL OR participant_count >= 0)
);

CREATE INDEX idx_cleanups_complaint_id ON cleanups (complaint_id);
CREATE INDEX idx_cleanups_owner ON cleanups (owner_user_id);
CREATE INDEX idx_cleanups_status ON cleanups (status);

-- A complaint can be locked by one owner at a time. Partial rather than a
-- plain unique constraint on complaint_id: a rejected cleanup must stay in the
-- table (it's history — "who tried and was turned down"), and the complaint
-- must be re-acceptable afterward, which means a second row with the same
-- complaint_id has to be allowed once the first is no longer active. Only
-- ACCEPTED and PROOF_SUBMITTED count as active; VERIFIED and REJECTED are
-- terminal and free the complaint up (VERIFIED because the complaint is
-- RESOLVED and done, REJECTED because it explicitly returns to REPORTED).
CREATE UNIQUE INDEX idx_cleanups_one_active_per_complaint
    ON cleanups (complaint_id)
    WHERE status IN ('ACCEPTED', 'PROOF_SUBMITTED');

-- One resolution award per complaint, per action — mirrors
-- idx_points_ledger_one_award_per_report in V3, extended to the two actions
-- this feature activates. Composite on (related_complaint_id, action_type),
-- not complaint alone: ISSUE_RESOLVED (to the owner) and OWN_REPORT_RESOLVED
-- (to the reporter) legitimately both exist for the same complaint, including
-- when they're the same person — v1 allows self-resolution deliberately (see
-- docs/PROCESS.md). What must never happen is either award posting twice for
-- one complaint, which this makes a database error rather than a quietly
-- inflated score.
CREATE UNIQUE INDEX idx_points_ledger_one_resolution_award_per_report
    ON points_ledger (related_complaint_id, action_type)
    WHERE action_type IN ('ISSUE_RESOLVED', 'OWN_REPORT_RESOLVED') AND points > 0;
