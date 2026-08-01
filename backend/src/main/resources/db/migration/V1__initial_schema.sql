-- Phase 1.1 — core report -> track loop
-- PostGIS is provided by the postgis/postgis image, but enable it explicitly
-- so this migration is self-contained on a plain postgres instance.
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE users (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(120)  NOT NULL,
    phone       VARCHAR(20)   NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Status of a report as it moves through the pipeline.
CREATE TYPE complaint_status AS ENUM ('REPORTED', 'IN_PROGRESS', 'RESOLVED');

-- Issue categories. The CV service (Phase 3) will predict these; until then
-- the reporter picks one. OTHER is the fallback so classification can never
-- block a submission.
CREATE TYPE issue_type AS ENUM ('POTHOLE', 'GARBAGE', 'SEWAGE', 'DRAINAGE', 'STREETLIGHT', 'OTHER');

CREATE TABLE complaints (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Short human-readable code the citizen quotes to track their report.
    tracking_id   VARCHAR(16)   NOT NULL UNIQUE,
    user_id       UUID          REFERENCES users (id) ON DELETE SET NULL,

    description   TEXT          NOT NULL,
    issue_type    issue_type    NOT NULL DEFAULT 'OTHER',
    status        complaint_status NOT NULL DEFAULT 'REPORTED',

    -- WGS-84 lat/lng. SRID 4326 is what GPS and web maps speak.
    location      geometry(Point, 4326) NOT NULL,
    address_text  TEXT,

    created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),

    -- Bangalore-ish sanity bounds; keeps obviously bad GPS out of the map.
    CONSTRAINT complaints_location_valid CHECK (
        ST_X(location) BETWEEN 74.0 AND 79.0
        AND ST_Y(location) BETWEEN 11.0 AND 15.0
    )
);

-- Spatial index: makes ST_DWithin / bounding-box queries fast instead of a
-- full scan. Required before the map and hotspot work in Phase 2.
CREATE INDEX idx_complaints_location ON complaints USING GIST (location);

-- The map and list views both sort newest-first.
CREATE INDEX idx_complaints_created_at ON complaints (created_at DESC);
CREATE INDEX idx_complaints_status ON complaints (status);

CREATE TABLE complaint_photos (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id  UUID        NOT NULL REFERENCES complaints (id) ON DELETE CASCADE,
    photo_url     TEXT        NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_complaint_photos_complaint_id ON complaint_photos (complaint_id);

-- Keep updated_at honest without relying on the application layer.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER complaints_set_updated_at
    BEFORE UPDATE ON complaints
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();
