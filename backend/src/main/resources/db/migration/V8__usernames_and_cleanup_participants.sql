ALTER TABLE users
    ADD COLUMN username VARCHAR(24),
    ADD COLUMN username_normalized VARCHAR(24);

UPDATE users
SET username = LEFT(
        regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9_]', '_', 'g')
        || '_' || substring(id::text, 1, 6),
        24
    ),
    username_normalized = LEFT(
        regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9_]', '_', 'g')
        || '_' || substring(id::text, 1, 6),
        24
    )
WHERE username IS NULL;

ALTER TABLE users
    ALTER COLUMN username SET NOT NULL,
    ALTER COLUMN username_normalized SET NOT NULL;

CREATE UNIQUE INDEX idx_users_username_normalized ON users (username_normalized);

CREATE TYPE cleanup_participant_status AS ENUM (
    'INVITED',
    'REQUESTED',
    'APPROVED',
    'REJECTED'
);

CREATE TABLE cleanup_participants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cleanup_id      UUID NOT NULL REFERENCES cleanups (id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    status          cleanup_participant_status NOT NULL,
    invited_by      UUID REFERENCES users (id) ON DELETE SET NULL,
    requested_at    TIMESTAMPTZ,
    approved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT cleanup_participants_unique_user UNIQUE (cleanup_id, user_id)
);

CREATE INDEX idx_cleanup_participants_cleanup ON cleanup_participants (cleanup_id);
CREATE INDEX idx_cleanup_participants_user ON cleanup_participants (user_id);
CREATE INDEX idx_cleanup_participants_status ON cleanup_participants (status);

CREATE TRIGGER trg_cleanup_participants_updated_at
BEFORE UPDATE ON cleanup_participants
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO cleanup_participants (cleanup_id, user_id, status, approved_at)
SELECT id, owner_user_id, 'APPROVED', accepted_at
FROM cleanups
ON CONFLICT (cleanup_id, user_id) DO NOTHING;

DROP INDEX idx_points_ledger_one_resolution_award_per_report;

CREATE UNIQUE INDEX idx_points_ledger_one_issue_resolved_award_per_user
    ON points_ledger (related_complaint_id, action_type, user_id)
    WHERE action_type = 'ISSUE_RESOLVED' AND points > 0;

CREATE UNIQUE INDEX idx_points_ledger_one_own_report_resolved_award_per_report
    ON points_ledger (related_complaint_id)
    WHERE action_type = 'OWN_REPORT_RESOLVED' AND points > 0;
