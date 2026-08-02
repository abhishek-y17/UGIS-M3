-- Phase 2.3 — GBA ward boundaries and complaint → ward routing.
--
-- 369 wards across the five Greater Bengaluru Authority corporations. The
-- polygons are loaded by scripts/load-wards.mjs; this migration only owns the
-- shape of the tables, so re-running the loader never needs a schema change.

CREATE TABLE wards (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Stable identity from the source file (its `id2`, e.g. "ward_369_final.1").
    -- The loader upserts on this, which is what makes a reload idempotent.
    source_id          TEXT NOT NULL UNIQUE,

    -- The ward number as published. NOT unique on its own: numbering restarts
    -- per corporation, so ward "2" is Aerocity in North and Kadirenahalli in
    -- South. Anything keyed on this alone would route complaints to the wrong
    -- corporation, silently. The real key is the pair below.
    ward_id            TEXT NOT NULL,
    ward_name          TEXT NOT NULL,
    ward_name_kn       TEXT,

    corporation        TEXT NOT NULL,
    corporation_kn     TEXT,
    corporation_id     TEXT NOT NULL,

    zone               TEXT,
    zone_name          TEXT,

    assembly           TEXT,
    assembly_name      TEXT,
    assembly_name_kn   TEXT,
    assembly_no        TEXT,

    ro_code            TEXT,
    ro_division        TEXT,
    aro_code           TEXT,
    aro_sub_division   TEXT,

    -- Census counts. Stored as integers; the source carries them as decimal
    -- strings ("20170.0"), which the loader casts.
    population_total   INTEGER,
    population_male    INTEGER,
    population_female  INTEGER,
    sc_total           INTEGER,
    sc_male            INTEGER,
    sc_female          INTEGER,
    st_total           INTEGER,
    st_male            INTEGER,
    st_female          INTEGER,

    -- Serial ranges carried in the source, kept verbatim rather than guessed at.
    low_range          INTEGER,
    high_range         INTEGER,

    -- Deliberately empty. Populated by hand later; nothing auto-routes to a
    -- named officer, so a stale or wrong contact cannot be acted on.
    officer_name       TEXT,
    officer_email      TEXT,
    officer_phone      TEXT,

    boundary           geometry(MultiPolygon, 4326) NOT NULL,

    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT wards_corporation_ward_unique UNIQUE (corporation_id, ward_id)
);

-- Point-in-polygon lookup on every complaint create goes through this.
CREATE INDEX idx_wards_boundary ON wards USING GIST (boundary);
CREATE INDEX idx_wards_corporation ON wards (corporation_id);

CREATE TRIGGER wards_set_updated_at
    BEFORE UPDATE ON wards
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- How a complaint's ward was resolved.
--
-- A null ward_id is ambiguous on its own — it could mean "not looked up yet"
-- or "looked up and the point is outside every ward". Those need different
-- handling (retry vs. don't), so the outcome is recorded explicitly.
CREATE TYPE ward_match AS ENUM ('PENDING', 'MATCHED', 'OUTSIDE');

ALTER TABLE complaints
    ADD COLUMN ward_id UUID REFERENCES wards (id) ON DELETE SET NULL,
    ADD COLUMN ward_match ward_match NOT NULL DEFAULT 'PENDING';

CREATE INDEX idx_complaints_ward ON complaints (ward_id);
