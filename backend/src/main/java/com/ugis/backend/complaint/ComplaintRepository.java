package com.ugis.backend.complaint;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ComplaintRepository extends JpaRepository<Complaint, UUID> {

	@EntityGraph(attributePaths = "photos")
	Optional<Complaint> findByTrackingId(String trackingId);

	boolean existsByTrackingId(String trackingId);

	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllBy(Pageable pageable);

	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllByStatus(ComplaintStatus status, Pageable pageable);

	/** 7.5 — one citizen's own reports, newest first, for the profile's "my activity" view. */
	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllByUser_Id(UUID userId, Pageable pageable);

	/**
	 * 2.3.5 — reports in one ward. `wardId` is a plain column on `complaints`
	 * (set by {@code ComplaintService.assignWard}), so this is an ordinary
	 * derived query — no join needed, unlike {@link #findAllByZoneKey}.
	 */
	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllByWardId(UUID wardId, Pageable pageable);

	/**
	 * 2.3.5 — reports in one zone. Zone lives on {@code wards}, not
	 * {@code complaints}, so this joins through {@code ward_id} — same
	 * attribution and same {@code corporation_id || '-' || zone} key as
	 * {@code PointsLedgerRepository.byZone}, for the reason documented there:
	 * the bare zone code repeats across all five corporations.
	 *
	 * <p>Native, so {@code @EntityGraph} can't eager-fetch photos here the way
	 * the derived queries above do — each returned complaint's photos load
	 * lazily instead, one query apiece. Acceptable at this endpoint's page
	 * size (capped at 100): a bounded handful of small extra queries, not
	 * cause enough to hand-roll a JOIN FETCH over raw SQL for a rarely-used
	 * filter.
	 */
	@Query(value = """
			SELECT c.* FROM complaints c
			JOIN wards w ON w.id = c.ward_id
			WHERE w.corporation_id || '-' || w.zone = :zoneKey
			ORDER BY c.created_at DESC
			""",
			countQuery = """
			SELECT count(*) FROM complaints c
			JOIN wards w ON w.id = c.ward_id
			WHERE w.corporation_id || '-' || w.zone = :zoneKey
			""",
			nativeQuery = true)
	Page<Complaint> findAllByZoneKey(@Param("zoneKey") String zoneKey, Pageable pageable);

	/**
	 * Everything inside a map viewport.
	 *
	 * {@code &&} is the PostGIS bounding-box overlap operator, which is what
	 * makes the GIST index on {@code location} do the work instead of a
	 * sequential scan. The cap is applied by the caller via {@link Pageable}.
	 */
	@Query(value = """
			SELECT * FROM complaints
			WHERE location && ST_MakeEnvelope(:minLng, :minLat, :maxLng, :maxLat, 4326)
			ORDER BY created_at DESC
			""", nativeQuery = true)
	List<Complaint> findWithinBounds(
			@Param("minLng") double minLng,
			@Param("minLat") double minLat,
			@Param("maxLng") double maxLng,
			@Param("maxLat") double maxLat,
			Pageable pageable);

	@EntityGraph(attributePaths = "photos")
	List<Complaint> findBy(Pageable pageable);

	long countByStatus(ComplaintStatus status);

	/**
	 * 2.4.1 — every report within {@code radiusMeters} of a point, nearest first.
	 *
	 * <p>Two predicates on purpose. {@code ST_DWithin} on {@code geography} is the
	 * accurate one — it measures real metres on the spheroid — but a geography
	 * cast cannot use the GIST index, which is built on the geometry column. So
	 * the {@code &&} bounding-box test runs first to let the index discard almost
	 * everything cheaply, and the geodesic test only refines what survives.
	 *
	 * <p>The expansion is deliberately generous: at Bangalore's latitude a degree
	 * of longitude is about 108.5 km, so dividing by 100 000 over-covers the
	 * requested radius rather than clipping the box and losing real matches.
	 */
	@Query(value = """
			SELECT * FROM complaints
			WHERE location && ST_Expand(ST_SetSRID(ST_MakePoint(:lng, :lat), 4326), :radiusMeters / 100000.0)
			  AND ST_DWithin(
			        location::geography,
			        ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
			        :radiusMeters)
			ORDER BY ST_Distance(
			        location::geography,
			        ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography)
			""", nativeQuery = true)
	List<Complaint> findNear(
			@Param("lng") double lng,
			@Param("lat") double lat,
			@Param("radiusMeters") double radiusMeters,
			Pageable pageable);

	/**
	 * 2.4.2 — hotspots via DBSCAN: groups of at least {@code minPoints} reports
	 * that sit within {@code epsMeters} of one another.
	 *
	 * <p>Density-based clustering, not a grid: it finds clusters of any shape and
	 * leaves genuinely isolated reports unclustered (a null cluster index) rather
	 * than forcing every point into a bucket. That is exactly the question being
	 * asked here — "where do complaints actually pile up" — and it is why the
	 * count of hotspots is a real finding rather than a parameter.
	 *
	 * <p>The geometry is projected to UTM zone 43N (SRID 32643) first, because
	 * {@code ST_ClusterDBSCAN} measures {@code eps} in the units of the
	 * coordinate system it is given. In 4326 those units are degrees, which are
	 * neither metres nor equal in both axes; 32643 covers 72°–78°E, which is
	 * Bangalore, and its units are metres.
	 *
	 * <p>{@code ST_MinimumBoundingRadius} returns the smallest circle enclosing
	 * the cluster, so the radius reported is the hotspot's real extent rather
	 * than a number chosen for display.
	 */
	@Query(value = """
			WITH points AS (
			    SELECT id, issue_type, status, created_at,
			           ST_Transform(location, 32643) AS m
			    FROM complaints
			),
			clustered AS (
			    SELECT points.*,
			           ST_ClusterDBSCAN(m, :epsMeters, :minPoints) OVER () AS cluster_index
			    FROM points
			),
			grouped AS (
			    SELECT cluster_index,
			           count(*) AS report_count,
			           count(*) FILTER (WHERE status <> 'RESOLVED') AS open_count,
			           max(created_at) AS latest_at,
			           mode() WITHIN GROUP (ORDER BY issue_type)::text AS dominant_issue,
			           ST_MinimumBoundingRadius(ST_Collect(m)) AS bounds
			    FROM clustered
			    WHERE cluster_index IS NOT NULL
			    GROUP BY cluster_index
			)
			SELECT report_count,
			       open_count,
			       latest_at,
			       dominant_issue,
			       (bounds).radius AS radius_meters,
			       ST_X(ST_Transform((bounds).center, 4326)) AS lng,
			       ST_Y(ST_Transform((bounds).center, 4326)) AS lat
			FROM grouped
			ORDER BY report_count DESC, latest_at DESC
			LIMIT :limit
			""", nativeQuery = true)
	List<HotspotRow> findHotspots(
			@Param("epsMeters") double epsMeters,
			@Param("minPoints") int minPoints,
			@Param("limit") int limit);

	/** Projection over {@link #findHotspots} — getters map to the column aliases. */
	interface HotspotRow {
		long getReportCount();

		long getOpenCount();

		Instant getLatestAt();

		String getDominantIssue();

		double getRadiusMeters();

		double getLng();

		double getLat();
	}
}
