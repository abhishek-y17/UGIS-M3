-- Product invariant, made a database guarantee: a report cannot exist without
-- at least one photo.
--
-- The frontend enforced this ("A photo is required to report an issue"), and
-- nothing else did. The API used to create a report in one request and attach
-- its photo in a second, so a dropped second request, a direct API call, or the
-- demo seeder (which only photographed ~65% of reports) could all leave a
-- report with no image. The create endpoint is now atomic — photo in the same
-- request, same transaction — and this is the backstop that holds regardless of
-- how a row gets in.
--
-- A deferred CONSTRAINT TRIGGER, not a CHECK: the rule spans two tables
-- (complaints, complaint_photos). It is checked once, at COMMIT, so a
-- transaction may INSERT the complaint and its photo in either order as long as
-- both are present by the end. Test transactions that roll back never reach the
-- check, which is the intended behaviour.
--
-- Existing rows are not retroactively validated (a trigger only fires on new
-- events). Any imageless complaint already in the table stays until it is
-- edited; the demo seeder's --clear + reseed brings demo data into compliance.

CREATE OR REPLACE FUNCTION complaints_require_photo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM complaint_photos cp WHERE cp.complaint_id = NEW.id
    ) THEN
        RAISE EXCEPTION 'complaint % has no photo; a report requires at least one', NEW.id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER complaints_require_photo_trg
    AFTER INSERT ON complaints
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION complaints_require_photo();

-- The other half: removing a complaint's last photo (or reparenting it) must
-- not leave the complaint imageless. Skipped when the complaint itself is gone
-- by COMMIT — an ON DELETE CASCADE that took the photos with it is fine.
CREATE OR REPLACE FUNCTION complaint_photos_keep_one() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM complaints c WHERE c.id = OLD.complaint_id)
       AND NOT EXISTS (
           SELECT 1 FROM complaint_photos cp WHERE cp.complaint_id = OLD.complaint_id
       ) THEN
        RAISE EXCEPTION 'complaint % would be left with no photo', OLD.complaint_id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER complaint_photos_keep_one_trg
    AFTER DELETE OR UPDATE OF complaint_id ON complaint_photos
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION complaint_photos_keep_one();
