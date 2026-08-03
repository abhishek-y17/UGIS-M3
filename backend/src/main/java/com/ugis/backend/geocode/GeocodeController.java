package com.ugis.backend.geocode;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.NonNull;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import lombok.extern.slf4j.Slf4j;

/**
 * Reverse geocoding for the report form's location picker.
 *
 * <p>A thin front for {@link NominatimClient}. The contract it presents to the
 * browser is deliberately forgiving: a name is a nicety, so "we could not get
 * one" is an ordinary response rather than something the caller has to catch.
 */
@RestController
@RequestMapping("/api/geocode")
@Slf4j
public class GeocodeController {

	/**
	 * Cacheable in the browser for an hour.
	 *
	 * <p>Street names do not change on that timescale; this is about a reporter
	 * nudging the pin back and forth over the same junction not costing anything.
	 * The server cache behind it is the one that protects the upstream limit.
	 */
	@NonNull
	private static final CacheControl CACHE = CacheControl.maxAge(1, TimeUnit.HOURS).cachePublic();

	private final NominatimClient nominatim;

	public GeocodeController(NominatimClient nominatim) {
		this.nominatim = nominatim;
	}

	/**
	 * The place name at a coordinate.
	 *
	 * <p>Always returns a body with a {@code found} flag. A 503 means the
	 * geocoder itself was unreachable, and is still a JSON body the picker can
	 * read — it shows coordinates and ward and moves on.
	 */
	@GetMapping(value = "/reverse", produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<Map<String, Object>> reverse(
			@RequestParam double lat,
			@RequestParam double lng) {

		try {
			Optional<ReversePlace> place = nominatim.reverse(lat, lng);
			if (place.isEmpty()) {
				return ResponseEntity.ok().cacheControl(CACHE).body(notFound("no-result"));
			}

			ReversePlace found = place.get();
			Map<String, Object> body = new LinkedHashMap<>();
			body.put("found", true);
			body.put("label", found.label());
			body.put("road", found.road());
			body.put("area", found.area());
			body.put("city", found.city());
			body.put("displayName", found.displayName());
			return ResponseEntity.ok().cacheControl(CACHE).body(body);

		} catch (GeocodingUnavailableException ex) {
			// Expected under load or when OSM is having a bad day. Logged at debug
			// so a flaky upstream does not fill the log with stack traces.
			log.debug("Reverse geocode unavailable for {},{}: {}", lat, lng, ex.getMessage());
			return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(notFound("unavailable"));
		}
	}

	private static Map<String, Object> notFound(String reason) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("found", false);
		body.put("reason", reason);
		return body;
	}
}
