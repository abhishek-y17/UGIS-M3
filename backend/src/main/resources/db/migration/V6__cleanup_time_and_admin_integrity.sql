-- Real-device bug fixes, v1:
--
-- 1. planned_date -> planned_at: the owner can now announce a cleaning time,
--    not just a date, so other citizens know when to show up and join. TIMESTAMPTZ
--    with a real time-of-day component; the DATE->TIMESTAMPTZ cast below
--    reads any existing value as local midnight, which is the only sensible
--    interpretation of a bare date that had no time recorded.
--
-- 2. participant_count stops being a client-supplied number that can disagree
--    with participant_names — see CleanupService, which now always derives it
--    server-side from the names list. No schema change needed for that half
--    of the fix; the column itself is unchanged, just how it's written.

ALTER TABLE cleanups RENAME COLUMN planned_date TO planned_at;
ALTER TABLE cleanups ALTER COLUMN planned_at TYPE TIMESTAMPTZ USING planned_at::timestamptz;

COMMENT ON COLUMN cleanups.planned_at IS
    'Owner-announced cleaning time, shown to other citizens before resolution so they can join. Display only.';
