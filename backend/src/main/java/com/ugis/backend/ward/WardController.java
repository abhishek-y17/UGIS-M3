package com.ugis.backend.ward;

import java.util.concurrent.TimeUnit;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.NonNull;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Ward and zone boundaries for the map (roadmap 2.3).
 *
 * <p>Read-only and slow-changing: ward boundaries move on an electoral
 * timetable, so every response here is cacheable for a day. That matters more
 * than it looks — these payloads dwarf the complaint data they sit under.
 */
@RestController
@RequestMapping("/api/wards")
public class WardController {

	/**
	 * Simplification tolerance in degrees, ≈2 m at this latitude.
	 *
	 * <p>Full precision is 1.9 MB of JSON for what draws as a one-pixel line.
	 * At ≈2 m the payload is a third of that and no vertex moves further than
	 * about a pixel even at street zoom, where these are already a background
	 * detail.
	 *
	 * <p>Simplification is per-polygon, so in principle two wards sharing an
	 * edge can have it thinned differently and drift apart. Bounded by the
	 * tolerance, that gap is sub-pixel until roughly zoom 17 — well past where
	 * anyone is reading ward boundaries — and the alternative, shipping every
	 * vertex, costs a megabyte and a half on a phone.
	 */
	private static final double WARD_TOLERANCE = 0.00002;

	/**
	 * Zones are only ever drawn zoomed out, where a coarser ≈5 m tolerance is
	 * indistinguishable and cuts 660 kB to under 100 kB.
	 */
	private static final double ZONE_TOLERANCE = 0.00005;

	@NonNull
	private static final CacheControl CACHE = CacheControl.maxAge(1, TimeUnit.DAYS).cachePublic();

	private final WardRepository wards;

	public WardController(WardRepository wards) {
		this.wards = wards;
	}

	/** The ten zone outlines, dissolved from their member wards. */
	@GetMapping(value = "/zones/geojson", produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<String> zones() {
		return ResponseEntity.ok().cacheControl(CACHE).body(wards.zoneBoundariesGeoJson(ZONE_TOLERANCE));
	}

	/** All 369 ward outlines. Fetched by the map only once it zooms in far enough to use them. */
	@GetMapping(value = "/geojson", produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<String> wards() {
		return ResponseEntity.ok().cacheControl(CACHE).body(wards.wardBoundariesGeoJson(WARD_TOLERANCE));
	}

	/** Bounding box of the whole ward set, so the map opens framed on it. */
	@GetMapping(value = "/extent", produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<String> extent() {
		return ResponseEntity.ok().cacheControl(CACHE).body(wards.extentJson());
	}

	/**
	 * All 369 wards as names and keys, no geometry — for the leaderboard's zone
	 * and ward pickers. A few tens of kB against the GeoJSON endpoint's 600.
	 */
	@GetMapping(value = "/list", produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<String> list() {
		return ResponseEntity.ok().cacheControl(CACHE).body(wards.wardListJson());
	}

	/**
	 * The ward containing a point — what the report form shows while the pin moves.
	 *
	 * <p>Falling outside every ward is a normal answer, not an error: the reporter
	 * has panned off the GBA area and needs to be told so. It comes back as
	 * {@code {"matched": false}} with a 200 rather than a 404, so the picker can
	 * render it without treating a routine outcome as a failed request.
	 */
	@GetMapping(value = "/at", produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<String> wardAt(
			@RequestParam double lat,
			@RequestParam double lng) {

		String ward = wards.findWardAtJson(lng, lat).orElse(null);
		String body = ward == null
				? "{\"matched\":false}"
				: "{\"matched\":true,\"ward\":" + ward + "}";

		return ResponseEntity.ok().cacheControl(CACHE).body(body);
	}
}
