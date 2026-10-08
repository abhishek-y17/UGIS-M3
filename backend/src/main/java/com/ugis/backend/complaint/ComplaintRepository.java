package com.ugis.backend.complaint;

import java.time.Instant;
import java.util.Collection;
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

	/*
	 * The paginated finders below deliberately carry no `@EntityGraph`.
	 *
	 * Fetching a collection alongside a `Pageable` forces Hibernate to apply
	 * the limit *in memory*: it loads every matching complaint and all their
	 * photos, then slices. Measured on the deployed instance, `?size=1` cost
	 * the same as `?size=100` — the whole table on every list request.
	 *
	 * Photos come from `findFirstThumbnails` instead: one extra indexed query
	 * for the page, the same batch shape `ComplaintService.summarise` already
	 * uses for ward labels. Pagination stays in SQL where it belongs.
	 */
	Page<Complaint> findAllBy(Pageable pageable);

	Page<Complaint> findAllByStatus(ComplaintStatus status, Pageable pageable);

	/** 7.5 — one citizen's own reports, newest first, for the profile's "my activity" view. */
	Page<Complaint> findAllByUser_Id(UUID userId, Pageable pageable);

	/**
	 * 2.3.5 — reports in one ward. `wardId` is a plain column on `complaints`
	 * (set by {@code ComplaintService.assignWard}), so this is an ordinary
	 * derived query — no join needed, unlike {@link #findAllByZoneKey}.
	 */
	Page<Complaint> findAllByWardId(UUID wardId, Pageable pageable);

	/**
	 * 2.3.5 — reports in one zone. Zone lives on {@code wards}, not
	 * {@code complaints}, so this joins through {@code ward_id} — same
	 * attribution and same {@code corporation_id || '-' || zone} key as
	 * {@code PointsLedgerRepository.byZone}, for the reason documented there:
	 * the bare zone code repeats across all five corporations.
	 *
	 * <p>Photos are not fetched here, and do not need to be: like every other
	 * paginated finder on this interface, the page's thumbnails are collected
	 * afterwards by {@link #findFirstThumbnails}.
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
	 * The first photo of each of the given complaints, in one query.
	 *
	 * <p>The list and map views show a single thumbnail per report, so loading
	 * the whole {@code photos} collection to read {@code get(0)} was always
	 * more than the caller needed — and doing it through a {@code Pageable}
	 * cost the entire table (see the note on the finders above).
	 *
	 * <p>{@code DISTINCT ON} picks one row per complaint, and the {@code ORDER
	 * BY} makes "first" mean the same thing it means in the map projection
	 * below: oldest photo, id breaking any tie. Rides
	 * {@code idx_complaint_photos_complaint_id}.
	 *
	 * <p>Never call with an empty collection — Postgres rejects {@code IN ()}.
	 * {@code ComplaintService.summarise} returns early instead.
	 */
	@Query(value = """
			SELECT DISTINCT ON (p.complaint_id)
			       p.complaint_id AS "complaintId",
			       p.photo_url    AS "photoUrl"
			FROM complaint_photos p
			WHERE p.complaint_id IN (:complaintIds)
			ORDER BY p.complaint_id, p.created_at, p.id
			""", nativeQuery = true)
	List<ThumbnailRow> findFirstThumbnails(@Param("complaintIds") Collection<UUID> complaintIds);

	/** One complaint's thumbnail, as returned by {@link #findFirstThumbnails}. */
	interface ThumbnailRow {
		UUID getComplaintId();

		String getPhotoUrl();
	}

	/**
	 * Map data for the GeoJSON endpoint: every column the map needs, and nothing
	 * else, in one round trip.
	 *
	 * <p>A flat projection rather than {@link Complaint} entities on purpose.
	 * Loading entities here meant {@link com.ugis.backend.complaint.dto.GeoJson}
	 * touched {@code complaint.getPhotos()} for every row, and this native query
	 * cannot carry an {@link EntityGraph} — so each of ~300 features fired its own
	 * {@code SELECT ... FROM complaint_photos}, ~300 extra round trips to a
	 * cross-region database (~8s in practice). The {@code LEFT JOIN LATERAL}
	 * folds the first photo into the same result set: one query, no lazy loads.
	 *
	 * <p>{@code &&} is the PostGIS bounding-box overlap operator, which lets the
	 * GIST index on {@code location} do the filtering instead of a sequential
	 * scan. The lateral subquery rides {@code idx_complaint_photos_complaint_id}.
	 */
	@Query(value = """
			SELECT c.tracking_id      AS "trackingId",
			       c.issue_type::text AS "issueType",
			       c.status::text     AS "status",
			       c.address_text     AS "addressText",
			       c.created_at       AS "createdAt",
			       ST_X(c.location)   AS "lng",
			       ST_Y(c.location)   AS "lat",
			       ph.photo_url       AS "thumbnailUrl"
			FROM complaints c
			LEFT JOIN LATERAL (
			    SELECT p.photo_url
			    FROM complaint_photos p
			    WHERE p.complaint_id = c.id
			    ORDER BY p.created_at, p.id
			    LIMIT 1
			) ph ON true
			WHERE c.location && ST_MakeEnvelope(:minLng, :minLat, :maxLng, :maxLat, 4326)
			ORDER BY c.created_at DESC
			LIMIT :limit
			""", nativeQuery = true)
	List<MapFeatureRow> findMapFeaturesWithinBounds(
			@Param("minLng") double minLng,
			@Param("minLat") double minLat,
			@Param("maxLng") double maxLng,
			@Param("maxLat") double maxLat,
			@Param("limit") int limit);

	/** As {@link #findMapFeaturesWithinBounds} but the whole table (capped). */
	@Query(value = """
			SELECT c.tracking_id      AS "trackingId",
			       c.issue_type::text AS "issueType",
			       c.status::text     AS "status",
			       c.address_text     AS "addressText",
			       c.created_at       AS "createdAt",
			       ST_X(c.location)   AS "lng",
			       ST_Y(c.location)   AS "lat",
			       ph.photo_url       AS "thumbnailUrl"
			FROM complaints c
			LEFT JOIN LATERAL (
			    SELECT p.photo_url
			    FROM complaint_photos p
			    WHERE p.complaint_id = c.id
			    ORDER BY p.created_at, p.id
			    LIMIT 1
			) ph ON true
			ORDER BY c.created_at DESC
			LIMIT :limit
			""", nativeQuery = true)
	List<MapFeatureRow> findMapFeatures(@Param("limit") int limit);

	/** One point on the map, flattened for {@link com.ugis.backend.complaint.dto.GeoJson}. */
	interface MapFeatureRow {
		String getTrackingId();

		String getIssueType();

		String getStatus();

		String getAddressText();

		Instant getCreatedAt();

		double getLng();

		double getLat();

		String getThumbnailUrl();
	}

	long countByStatus(ComplaintStatus status);

	@Query(value = """
			SELECT issue_type AS "issueType",
			       count(*) AS total,
			       count(*) FILTER (WHERE status = 'REPORTED') AS reported,
			       count(*) FILTER (WHERE status = 'IN_PROGRESS') AS "inProgress",
			       count(*) FILTER (WHERE status = 'RESOLVED') AS resolved
			FROM complaints
			GROUP BY issue_type
			ORDER BY count(*) DESC, issue_type ASC
			""", nativeQuery = true)
	List<IssueStatsRow> countByIssueType();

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

	interface IssueStatsRow {
		String getIssueType();

		long getTotal();

		long getReported();

		long getInProgress();

		long getResolved();
	}
}
