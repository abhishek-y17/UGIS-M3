/**
 * Loads the GBA ward boundaries into PostGIS.
 *
 * Idempotent: upserts on the source file's own `id2`, so running it twice
 * leaves 369 rows, not 738.
 *
 * Two properties of the source file drive most of what happens here.
 *
 * 1. Coordinates are stored [latitude, longitude]. GeoJSON and PostGIS both
 *    expect [longitude, latitude], so loading as-is puts every ward in the
 *    Indian Ocean and ST_Contains silently matches nothing — no error, just a
 *    routing feature that never fires. The flip is done with
 *    ST_FlipCoordinates in the database rather than by rewriting the file, so
 *    the source stays untouched and the correction is visible in SQL.
 *
 * 2. Nineteen features are GeometryCollections holding a Polygon *and* a
 *    LineString — residue from a KML export. ST_CollectionExtract(g, 3) keeps
 *    only the polygonal parts; feeding the LineString through would fail the
 *    MultiPolygon column constraint.
 *
 * Usage:  node scripts/load-wards.mjs [path-to-geojson]
 * Reads PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE, or uses the docker-compose
 * defaults via `docker exec ugis-db psql`.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SOURCE =
  process.argv[2] ?? join(import.meta.dirname, "..", "docs", "wards_bengaluru_gba.geojson");

/** Dollar-quoting sidesteps every escaping question for Kannada text and apostrophes. */
function q(value) {
  if (value === null || value === undefined || value === "") return "NULL";
  return `$ugis$${value}$ugis$`;
}

/** The source carries numbers as decimal strings ("20170.0"). */
function int(value) {
  if (value === null || value === undefined || value === "") return "NULL";
  const n = Number(value);
  return Number.isFinite(n) ? String(Math.round(n)) : "NULL";
}

const geojson = JSON.parse(readFileSync(SOURCE, "utf8"));
const features = geojson.features ?? [];
if (features.length === 0) throw new Error(`No features in ${SOURCE}`);

const rows = features.map((f) => {
  const p = f.properties;
  return `(
    ${q(p.id2)}, ${q(p.ward_id)}, ${q(p.ward_name)}, ${q(p.ward_name_kn)},
    ${q(p.Corporation)}, ${q(p.corporation_kn)}, ${q(p.corporation_id)},
    ${q(p.zone)}, ${q(p.zone_name)},
    ${q(p.Assembly)}, ${q(p.ac)}, ${q(p.ac_kn)}, ${q(p.ac_no)},
    ${q(p.RO_Code)}, ${q(p.RO_Division)}, ${q(p.ARO_Code)}, ${q(p["ARO_ Sub Division"])},
    ${int(p.TOT_P)}, ${int(p.TOT_M)}, ${int(p.TOT_F)},
    ${int(p.SC_P)}, ${int(p.SC_M)}, ${int(p.SC_F)},
    ${int(p.ST_P)}, ${int(p.ST_M)}, ${int(p.ST_F)},
    ${int(p.low_range)}, ${int(p.high_range)},
    ${q(JSON.stringify(f.geometry))}
  )`;
});

const sql = `
\\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE ward_stage (
    source_id TEXT, ward_id TEXT, ward_name TEXT, ward_name_kn TEXT,
    corporation TEXT, corporation_kn TEXT, corporation_id TEXT,
    zone TEXT, zone_name TEXT,
    assembly TEXT, assembly_name TEXT, assembly_name_kn TEXT, assembly_no TEXT,
    ro_code TEXT, ro_division TEXT, aro_code TEXT, aro_sub_division TEXT,
    population_total INTEGER, population_male INTEGER, population_female INTEGER,
    sc_total INTEGER, sc_male INTEGER, sc_female INTEGER,
    st_total INTEGER, st_male INTEGER, st_female INTEGER,
    low_range INTEGER, high_range INTEGER,
    geom_json TEXT
) ON COMMIT DROP;

INSERT INTO ward_stage VALUES
${rows.join(",\n")};

-- Evidence for the axis correction, printed before anything is written.
\\echo ''
\\echo '--- axis check: raw file vs flipped ---'
SELECT
    round(ST_XMin(ST_Extent(g))::numeric, 4) AS raw_x_min,
    round(ST_XMax(ST_Extent(g))::numeric, 4) AS raw_x_max,
    round(ST_YMin(ST_Extent(g))::numeric, 4) AS raw_y_min,
    round(ST_YMax(ST_Extent(g))::numeric, 4) AS raw_y_max
FROM (SELECT ST_GeomFromGeoJSON(geom_json) AS g FROM ward_stage) s;

SELECT
    round(ST_XMin(ST_Extent(g))::numeric, 4) AS fixed_lon_min,
    round(ST_XMax(ST_Extent(g))::numeric, 4) AS fixed_lon_max,
    round(ST_YMin(ST_Extent(g))::numeric, 4) AS fixed_lat_min,
    round(ST_YMax(ST_Extent(g))::numeric, 4) AS fixed_lat_max
FROM (SELECT ST_FlipCoordinates(ST_GeomFromGeoJSON(geom_json)) AS g FROM ward_stage) s;

-- Which polygons the source ships broken, reported every run so a future
-- version of the file can be compared against this one. Self-intersections are
-- not cosmetic: GEOS raises TopologyException on overlap and intersection
-- tests, so anything beyond a plain point-in-polygon lookup fails outright.
\\echo ''
\\echo '--- polygons repaired by ST_MakeValid (invalid in the source) ---'
SET client_min_messages = warning;
SELECT corporation, ward_id, ward_name,
       ST_IsValidReason(g) AS reason,
       round((ST_Area(ST_Multi(ST_CollectionExtract(ST_MakeValid(g), 3))::geography)
              - ST_Area(g::geography))::numeric, 1) AS area_change_m2
FROM (
    SELECT corporation, ward_id, ward_name,
           ST_SetSRID(ST_CollectionExtract(ST_FlipCoordinates(ST_GeomFromGeoJSON(geom_json)), 3), 4326) AS g
    FROM ward_stage
) s
WHERE NOT ST_IsValid(g)
ORDER BY corporation, ward_id;

INSERT INTO wards (
    source_id, ward_id, ward_name, ward_name_kn,
    corporation, corporation_kn, corporation_id,
    zone, zone_name,
    assembly, assembly_name, assembly_name_kn, assembly_no,
    ro_code, ro_division, aro_code, aro_sub_division,
    population_total, population_male, population_female,
    sc_total, sc_male, sc_female,
    st_total, st_male, st_female,
    low_range, high_range,
    boundary
)
SELECT
    source_id, ward_id, ward_name, ward_name_kn,
    corporation, corporation_kn, corporation_id,
    zone, zone_name,
    assembly, assembly_name, assembly_name_kn, assembly_no,
    ro_code, ro_division, aro_code, aro_sub_division,
    population_total, population_male, population_female,
    sc_total, sc_male, sc_female,
    st_total, st_male, st_female,
    low_range, high_range,
    -- Order matters. Flip first (the source is [lat, lon]); extract polygons to
    -- drop the LineStrings the KML export left in 19 GeometryCollections;
    -- MakeValid to repair self-intersections; extract again because MakeValid
    -- can itself hand back a collection; then Multi for the column type.
    ST_Multi(
        ST_CollectionExtract(
            ST_MakeValid(
                ST_SetSRID(
                    ST_CollectionExtract(
                        ST_FlipCoordinates(ST_GeomFromGeoJSON(geom_json)),
                        3
                    ),
                    4326
                )
            ),
            3
        )
    )
FROM ward_stage
ON CONFLICT (source_id) DO UPDATE SET
    ward_id           = EXCLUDED.ward_id,
    ward_name         = EXCLUDED.ward_name,
    ward_name_kn      = EXCLUDED.ward_name_kn,
    corporation       = EXCLUDED.corporation,
    corporation_kn    = EXCLUDED.corporation_kn,
    corporation_id    = EXCLUDED.corporation_id,
    zone              = EXCLUDED.zone,
    zone_name         = EXCLUDED.zone_name,
    assembly          = EXCLUDED.assembly,
    assembly_name     = EXCLUDED.assembly_name,
    assembly_name_kn  = EXCLUDED.assembly_name_kn,
    assembly_no       = EXCLUDED.assembly_no,
    ro_code           = EXCLUDED.ro_code,
    ro_division       = EXCLUDED.ro_division,
    aro_code          = EXCLUDED.aro_code,
    aro_sub_division  = EXCLUDED.aro_sub_division,
    population_total  = EXCLUDED.population_total,
    population_male   = EXCLUDED.population_male,
    population_female = EXCLUDED.population_female,
    sc_total          = EXCLUDED.sc_total,
    sc_male           = EXCLUDED.sc_male,
    sc_female         = EXCLUDED.sc_female,
    st_total          = EXCLUDED.st_total,
    st_male           = EXCLUDED.st_male,
    st_female         = EXCLUDED.st_female,
    low_range         = EXCLUDED.low_range,
    high_range        = EXCLUDED.high_range,
    boundary          = EXCLUDED.boundary;
    -- officer_* columns are intentionally absent: a reload must never wipe
    -- contacts entered by hand.

COMMIT;
`;

const file = join(tmpdir(), "ugis-load-wards.sql");
writeFileSync(file, sql, "utf8");
console.log(`Prepared ${features.length} wards → ${file}`);

// Piping through `docker exec -i` keeps this working with the compose setup
// without needing psql installed on the host.
const psql = execFileSync(
  "docker",
  ["exec", "-i", process.env.UGIS_DB_CONTAINER ?? "ugis-db", "psql", "-U", "ugis", "-d", "ugis", "-v", "ON_ERROR_STOP=1"],
  { input: readFileSync(file), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
console.log(psql);
