package com.ugis.backend.complaint;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.ComplaintSummary;
import com.ugis.backend.complaint.dto.ComplaintStats;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.complaint.dto.GeoJson;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/complaints")
public class ComplaintController {

	private static final int MAX_PAGE_SIZE = 100;

	/**
	 * Upper bound on features in one map response. Clustering happens in the
	 * browser, so this is about payload size, not what the map can draw.
	 */
	private static final int MAX_MAP_FEATURES = 5000;

	/**
	 * Radius bounds for the spatial queries. The floor keeps a zero or negative
	 * radius out of PostGIS; the ceiling stops one request asking for a cluster
	 * search across the whole state.
	 */
	private static final double MIN_RADIUS_METERS = 10;
	private static final double MAX_RADIUS_METERS = 5000;

	private static final int MAX_HOTSPOTS = 500;

	/**
	 * Shared-cache policy for the public read endpoints below.
	 *
	 * <p>Every response here was {@code no-store} — Spring Security's default —
	 * so a click on any page that reads reports paid a full round trip to this
	 * instance, which runs on a fraction of a CPU. {@code s-maxage} lets the CDN
	 * in front of the app absorb that: one request per minute reaches the JVM
	 * and everyone else is served from an edge near them.
	 *
	 * <p>{@code max-age=0} keeps private caches out of it, so the browser always
	 * asks — it just asks the edge rather than Bengaluru's only backend.
	 * {@code stale-while-revalidate} then means a cold minute serves the
	 * previous answer instantly and refreshes behind the request, which is also
	 * what keeps a cold start from ever being visible.
	 *
	 * <p><strong>Public endpoints only.</strong> Anything self-scoped — {@code
	 * /mine} below, {@code /api/profile}, {@code /api/points/me}, {@code
	 * /api/cleanups/mine} — must keep Spring Security's {@code no-store}: a
	 * shared cache holding one citizen's reports would hand them to the next
	 * caller. See {@code EndpointAccessIntegrationTest}.
	 */
	private static final CacheControl PUBLIC_READ = CacheControl.maxAge(Duration.ZERO)
			.cachePublic()
			.sMaxAge(Duration.ofSeconds(60))
			.staleWhileRevalidate(Duration.ofMinutes(5));

	private final ComplaintService service;

	public ComplaintController(ComplaintService service) {
		this.service = service;
	}

	/**
	 * 1.2.5 — create a report and hand back its tracking ID. Authenticated only (Phase 7).
	 *
	 * <p>Multipart: the {@code report} part carries the JSON fields, the
	 * {@code file} part carries the photo. Both are required — a report has no
	 * meaning without an image (see {@code V12__complaints_require_photo.sql}),
	 * so the two are created in one transaction rather than a create call
	 * followed by a separate upload that might never arrive.
	 */
	@PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<ComplaintResponse> create(
			@Valid @RequestPart("report") CreateComplaintRequest request,
			@RequestPart("file") MultipartFile file,
			@AuthenticationPrincipal Jwt jwt) {
		ComplaintResponse created = service.create(request, file, jwt);
		return ResponseEntity
				.status(HttpStatus.CREATED)
				.header(HttpHeaders.LOCATION, "/api/complaints/" + created.trackingId())
				.body(created);
	}

	/**
	 * 1.3.3 — attach a photo to a report.
	 *
	 * <p>Keyed by tracking ID rather than the internal UUID so the whole public
	 * API speaks one identifier.
	 */
	@PostMapping(path = "/{trackingId}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ComplaintResponse uploadPhoto(
			@PathVariable String trackingId,
			@RequestParam("file") MultipartFile file,
			@AuthenticationPrincipal Jwt jwt) {
		return service.attachPhoto(trackingId, file, jwt);
	}

	/** 1.2.6 — track a report by the code shown after submission. */
	@GetMapping("/{trackingId}")
	public ResponseEntity<ComplaintResponse> getByTrackingId(@PathVariable String trackingId) {
		return ResponseEntity.ok()
				.cacheControl(PUBLIC_READ)
				.body(service.findByTrackingId(trackingId));
	}

	/**
	 * 7.5 — the caller's own reports, for the profile's "my activity" view.
	 * Authenticated only, and self-scoped by construction — see
	 * {@code ComplaintService#mine}.
	 */
	@GetMapping("/mine")
	public Map<String, Object> mine(
			@AuthenticationPrincipal Jwt jwt,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {

		PageRequest pageable = PageRequest.of(
				Math.max(page, 0),
				Math.clamp(size, 1, MAX_PAGE_SIZE),
				Sort.by(Sort.Direction.DESC, "createdAt"));

		Page<ComplaintSummary> result = service.mine(jwt, pageable);
		return Map.of(
				"items", result.getContent(),
				"page", result.getNumber(),
				"size", result.getSize(),
				"totalItems", result.getTotalElements(),
				"totalPages", result.getTotalPages(),
				"hasMore", result.hasNext());
	}

	/**
	 * 2.1.2 — map data as GeoJSON, consumed directly by MapLibre's clustering
	 * and heatmap layers.
	 *
	 * <p>Pass all four bounds to restrict to a viewport; omit them for
	 * everything (capped). Partial bounds are ignored rather than guessed at.
	 */
	@GetMapping("/geojson")
	public ResponseEntity<GeoJson.FeatureCollection> geojson(
			@RequestParam(required = false) Double minLng,
			@RequestParam(required = false) Double minLat,
			@RequestParam(required = false) Double maxLng,
			@RequestParam(required = false) Double maxLat,
			@RequestParam(defaultValue = "2000") int limit) {

		ComplaintService.BoundingBox bounds = null;
		if (minLng != null && minLat != null && maxLng != null && maxLat != null) {
			bounds = new ComplaintService.BoundingBox(
					minLng.doubleValue(), minLat.doubleValue(),
					maxLng.doubleValue(), maxLat.doubleValue());
		}

		return ResponseEntity.ok()
				.cacheControl(PUBLIC_READ)
				.body(service.mapFeatures(bounds, Math.clamp(limit, 1, MAX_MAP_FEATURES)));
	}

	/**
	 * 2.4.2 — hotspots: places where reports actually pile up, found with
	 * DBSCAN rather than drawn by eye.
	 *
	 * <p>{@code radiusMeters} is how close two reports must be to count as
	 * neighbours, and {@code minReports} is the smallest group worth calling a
	 * hotspot. Both are query parameters because the honest answer to "what is a
	 * hotspot" depends on the street: 150 m and 3 reports suit a city road.
	 */
	@GetMapping("/hotspots")
	public ResponseEntity<GeoJson.FeatureCollection> hotspots(
			@RequestParam(defaultValue = "150") double radiusMeters,
			@RequestParam(defaultValue = "3") int minReports,
			@RequestParam(defaultValue = "200") int limit) {

		return ResponseEntity.ok()
				.cacheControl(PUBLIC_READ)
				.body(service.hotspots(
						Math.clamp(radiusMeters, MIN_RADIUS_METERS, MAX_RADIUS_METERS),
						// Two reports in the same place is a coincidence, not a pattern.
						Math.clamp(minReports, 2, 100),
						Math.clamp(limit, 1, MAX_HOTSPOTS)));
	}

	/**
	 * 2.4.1 — reports within a radius of a point, nearest first.
	 *
	 * <p>Used by the map to list what a hotspot is actually made of. Distance is
	 * measured on the spheroid, so the radius is real metres rather than degrees
	 * that would mean different things north and east.
	 */
	@GetMapping("/nearby")
	public ResponseEntity<GeoJson.FeatureCollection> nearby(
			@RequestParam double lat,
			@RequestParam double lng,
			@RequestParam(defaultValue = "250") double radiusMeters,
			@RequestParam(defaultValue = "50") int limit) {

		return ResponseEntity.ok()
				.cacheControl(PUBLIC_READ)
				.body(service.nearby(
						lng, lat,
						Math.clamp(radiusMeters, MIN_RADIUS_METERS, MAX_RADIUS_METERS),
						Math.clamp(limit, 1, MAX_PAGE_SIZE)));
	}

	/** Counts for the map's floating stat pill. */
	@GetMapping("/stats")
	public ResponseEntity<ComplaintStats> stats() {
		return ResponseEntity.ok().cacheControl(PUBLIC_READ).body(service.stats());
	}

	/**
	 * 1.2.7 / 2.3.5 — list reports, newest first. Includes lat/lng for the map.
	 *
	 * <p>{@code wardId} and {@code zoneKey} scope the list to one ward or zone —
	 * {@code wardId} wins if both are given. An unrecognised value of either
	 * matches nothing rather than erroring, same as the leaderboard's
	 * unknown-zone handling; a malformed {@code wardId} (not a UUID) is caught
	 * by Spring's own parameter binding and reported as a 400, same as every
	 * other typed query parameter on this controller.
	 */
	@GetMapping
	public ResponseEntity<Map<String, Object>> list(
			@RequestParam(required = false) ComplaintStatus status,
			@RequestParam(required = false) UUID wardId,
			@RequestParam(required = false) String zoneKey,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {

		PageRequest pageable = PageRequest.of(
				Math.max(page, 0),
				Math.clamp(size, 1, MAX_PAGE_SIZE),
				Sort.by(Sort.Direction.DESC, "createdAt"));

		Page<ComplaintSummary> result = service.list(status, wardId, zoneKey, pageable);
		List<ComplaintSummary> items = result.getContent();

		return ResponseEntity.ok()
				.cacheControl(PUBLIC_READ)
				.body(Map.of(
						"items", items,
						"page", result.getNumber(),
						"size", result.getSize(),
						"totalItems", result.getTotalElements(),
						"totalPages", result.getTotalPages(),
						"hasMore", result.hasNext()));
	}
}
