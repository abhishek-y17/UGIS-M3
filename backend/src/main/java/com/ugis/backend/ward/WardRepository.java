package com.ugis.backend.ward;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WardRepository extends JpaRepository<Ward, UUID> {

	/**
	 * 2.3.4 — the ward containing a point, or empty if it falls outside every
	 * ward.
	 *
	 * <p>{@code &&} runs first so the GIST index on {@code boundary} narrows the
	 * candidates to a handful of bounding boxes; {@code ST_Contains} then does
	 * the exact test on those.
	 *
	 * <p>{@code ST_Contains} excludes points lying exactly on a boundary, so a
	 * report on a shared edge between two wards matches neither and is recorded
	 * as OUTSIDE rather than being assigned arbitrarily. With GPS accurate to
	 * metres and boundaries stored to seven decimal places, an exact edge hit is
	 * effectively unreachable — and guessing between two wards would be worse
	 * than saying nothing.
	 */
	@Query(value = """
			SELECT id FROM wards
			WHERE boundary && ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)
			  AND ST_Contains(boundary, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326))
			LIMIT 1
			""", nativeQuery = true)
	Optional<UUID> findIdContaining(@Param("lng") double lng, @Param("lat") double lat);

	/**
	 * The ward at a point, as JSON, for the report form's location picker.
	 *
	 * <p>Deliberately separate from {@link #findIdContaining}: that one answers
	 * "which row do I store on the complaint", this one answers "what do I show
	 * the reporter". Sharing a query would mean either loading the whole entity
	 * to route a complaint, or a second round trip to name the ward on screen.
	 *
	 * <p>Same index-then-exact-test shape, and the same edge semantics — a point
	 * on a shared boundary matches neither ward, and the caller renders that as
	 * "outside the GBA area" rather than guessing.
	 */
	@Query(value = """
			SELECT json_build_object(
			    'wardId', ward_id,
			    'wardName', ward_name,
			    'corporation', corporation,
			    'zone', zone,
			    'zoneName', zone_name
			)::text
			FROM wards
			WHERE boundary && ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)
			  AND ST_Contains(boundary, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326))
			LIMIT 1
			""", nativeQuery = true)
	Optional<String> findWardAtJson(@Param("lng") double lng, @Param("lat") double lat);

	/**
	 * All 369 ward outlines as a GeoJSON FeatureCollection.
	 *
	 * <p>Assembled by Postgres rather than mapped through JTS and a DTO. This is
	 * a straight projection with no per-feature logic — going via entities would
	 * mean loading 369 polygons into the heap to immediately serialise them
	 * back out, and {@code json_build_object} does it in one pass.
	 *
	 * <p>{@code tolerance} is in degrees. Full precision is roughly 1.9 MB of
	 * JSON, which is a lot to push at a phone for what renders as a hairline;
	 * see {@link WardController} for how the default was chosen.
	 */
	@Query(value = """
			SELECT json_build_object(
			    'type', 'FeatureCollection',
			    'features', COALESCE(json_agg(json_build_object(
			        'type', 'Feature',
			        'geometry', ST_AsGeoJSON(ST_SimplifyPreserveTopology(boundary, :tolerance), 5)::json,
			        'properties', json_build_object(
			            'wardId', ward_id,
			            'wardName', ward_name,
			            'corporation', corporation,
			            'zone', zone,
			            'zoneName', zone_name
			        )
			    )), '[]'::json)
			)::text
			FROM wards
			""", nativeQuery = true)
	String wardBoundariesGeoJson(@Param("tolerance") double tolerance);

	/**
	 * 2.3 — zone outlines, dissolved from the wards that make them up.
	 *
	 * <p>{@code ST_Union} as an aggregate merges the member polygons and drops
	 * the shared interior edges, so ten zone outlines come back rather than 369
	 * ward outlines drawn on top of each other. Grouping is on
	 * {@code (corporation_id, zone)} because zone codes are only "Zone1"/"Zone2"
	 * and repeat across all five corporations.
	 *
	 * <p>Two zones legitimately come back as MultiPolygons, and one carries a
	 * 0.41 km² hole where the Aerocity ward of another zone is enclosed inside
	 * it. Both are real features of the boundary set, not dissolve artefacts.
	 */
	@Query(value = """
			WITH zones AS (
			    SELECT corporation_id,
			           corporation,
			           zone,
			           zone_name,
			           count(*) AS ward_count,
			           ST_Union(boundary) AS geom
			    FROM wards
			    GROUP BY corporation_id, corporation, zone, zone_name
			)
			SELECT json_build_object(
			    'type', 'FeatureCollection',
			    'features', COALESCE(json_agg(json_build_object(
			        'type', 'Feature',
			        'geometry', ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, :tolerance), 5)::json,
			        'properties', json_build_object(
			            'zoneKey', corporation_id || '-' || zone,
			            'zone', zone,
			            'zoneName', zone_name,
			            'corporation', corporation,
			            'corporationId', corporation_id,
			            'wardCount', ward_count
			        )
			    )), '[]'::json)
			)::text
			FROM zones
			""", nativeQuery = true)
	String zoneBoundariesGeoJson(@Param("tolerance") double tolerance);

	/**
	 * Every ward as a flat list, without geometry — for the leaderboard's zone
	 * and ward pickers (roadmap 6.5).
	 *
	 * <p>Deliberately not the GeoJSON endpoint. That one is 600 kB of polygons
	 * simplified for drawing; a dropdown needs names and keys, and shipping the
	 * boundaries to populate a {@code <select>} would be most of a megabyte for
	 * text nobody plots.
	 *
	 * <p>{@code zoneKey} is composed here rather than in the client so the
	 * corporation-qualified form has one definition, matching the zone
	 * boundaries endpoint and the leaderboard query.
	 */
	@Query(value = """
			SELECT json_build_object(
			    'wards', COALESCE(json_agg(json_build_object(
			        'id', id,
			        'wardId', ward_id,
			        'wardName', ward_name,
			        'corporation', corporation,
			        'corporationId', corporation_id,
			        'zone', zone,
			        'zoneName', zone_name,
			        'zoneKey', corporation_id || '-' || zone
			    ) ORDER BY corporation, zone, ward_name), '[]'::json)
			)::text
			FROM wards
			""", nativeQuery = true)
	String wardListJson();

	/**
	 * Bounding box of every ward, for framing the map on first load.
	 *
	 * <p>Derived rather than hard-coded so it stays correct if the boundary set
	 * is ever reloaded with a different footprint.
	 */
	@Query(value = """
			SELECT json_build_object(
			    'minLng', ST_XMin(e), 'minLat', ST_YMin(e),
			    'maxLng', ST_XMax(e), 'maxLat', ST_YMax(e)
			)::text
			FROM (SELECT ST_Extent(boundary) AS e FROM wards) s
			""", nativeQuery = true)
	String extentJson();
}
