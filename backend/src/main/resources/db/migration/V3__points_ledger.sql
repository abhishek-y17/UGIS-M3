-- Phase 6.1 — the points ledger.
--
-- The source of truth for gamification. Rankings are derived from this table by
-- SQL aggregation; there is deliberately no stored "total points" column and no
-- Redis sorted set. A cached total is a second source of truth that drifts from
-- the events that produced it, and once it drifts there is no way to tell which
-- one is wrong. Aggregating on read is slower and always correct, which is the
-- right trade at this size. Redis (roadmap 6.2) becomes an optimisation over
-- this table if and when the read cost is measured to matter — not before.

-- What a citizen can be awarded points for.
--
-- Only REPORT_SUBMITTED is issued today. The rest are defined here because the
-- ledger has to be able to record them the day the flows that earn them exist,
-- and adding an enum value later means another migration. Nothing awards them
-- yet — see PointsAction, where each is marked live or dormant.
CREATE TYPE points_action AS ENUM (
    'REPORT_SUBMITTED',
    'REPORT_CONFIRMED_GENUINE',
    'ISSUE_RESOLVED',
    'OWN_REPORT_RESOLVED',
    'CLEANUP_ACCEPTED'
);

CREATE TABLE points_ledger (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- CASCADE, not SET NULL: a ledger row with no owner cannot be ranked, so it
    -- would sit in the table inflating nothing and belonging to no one. If a
    -- user is erased, their points go with them — which is also what a deletion
    -- request under a privacy law would require.
    user_id              UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,

    action_type          points_action NOT NULL,

    -- Signed on purpose. A correction is a new row with negative points, never
    -- an edit to the row being corrected: the history of what was awarded and
    -- then taken back is itself the audit trail.
    points               INTEGER NOT NULL,

    -- SET NULL rather than CASCADE. Points that were earned stay earned even if
    -- the complaint record is later removed; un-awarding them would be a silent
    -- edit to history. The consequence is deliberate and documented: such a row
    -- keeps counting on the overall board but drops off the zone and ward
    -- boards, because those are derived by joining through this column.
    related_complaint_id UUID REFERENCES complaints (id) ON DELETE SET NULL,

    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Free text for corrections and manual awards — why, not what.
    note                 TEXT
);

-- Every leaderboard groups by user; every "recent activity" view orders by time.
CREATE INDEX idx_points_ledger_user ON points_ledger (user_id);
CREATE INDEX idx_points_ledger_created ON points_ledger (created_at);

-- Zone and ward boards join through the complaint, so this is a hot path too.
CREATE INDEX idx_points_ledger_complaint ON points_ledger (related_complaint_id);

-- One positive submission award per complaint, ever.
--
-- Partial rather than a plain UNIQUE on (related_complaint_id, action_type):
-- a correction is a *negative* REPORT_SUBMITTED row for the same complaint, and
-- a full unique constraint would make corrections impossible — the one thing
-- the append-only design exists to allow. This permits exactly one award and
-- any number of clawbacks, and makes a double-award a database error rather
-- than a quietly inflated score.
CREATE UNIQUE INDEX idx_points_ledger_one_award_per_report
    ON points_ledger (related_complaint_id)
    WHERE action_type = 'REPORT_SUBMITTED' AND points > 0;

-- No updated_at column and no update trigger, unlike every other table here.
-- That absence is the point: rows are append-only. The invariant is enforced in
-- the application (PointsLedgerRepository exposes no update or delete path) and
-- stated here. Enforcing it in the database as well — a rule that raises on
-- UPDATE/DELETE, or revoking those grants from the application role — is a
-- deliberate follow-up, not an oversight; it would also block routine cleanup
-- of test rows, so it is a choice to make once the deployment role exists.
COMMENT ON TABLE points_ledger IS
    'Append-only. Never UPDATE or DELETE; corrections are new rows with negative points.';
