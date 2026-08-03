package com.ugis.backend.geocode;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import lombok.extern.slf4j.Slf4j;

/**
 * Reverse geocoding through Nominatim (OpenStreetMap).
 *
 * <p>This runs server-side rather than from the browser for three reasons, none
 * of them incidental:
 *
 * <ul>
 * <li>Nominatim requires a descriptive {@code User-Agent} and blocks traffic
 * without one. JavaScript is forbidden from setting that header, so a browser
 * call is anonymous by construction.</li>
 * <li>The one-request-per-second limit is per <em>application</em>, not per
 * user. A debounce in the browser bounds one reporter; twenty reporters
 * debouncing independently still produce twenty requests a second. Only a
 * single shared gate can hold the actual limit.</li>
 * <li>A cache here is shared by every reporter. Reports cluster on the same
 * stretches of road, so the hit rate is far better than any per-browser cache
 * could manage, and repeat lookups cost nothing upstream.</li>
 * </ul>
 *
 * <p>Nothing here is allowed to hold up a report. Every failure path — upstream
 * down, too slow, rate-limit queue full, malformed answer — degrades to "no
 * name available", and the picker keeps showing coordinates and the ward from
 * our own database.
 */
@Service
@Slf4j
public class NominatimClient {

	/**
	 * Cache-key precision. Four decimal places is about 11 m at this latitude —
	 * finer than the road names being looked up, and coarse enough that a hand
	 * jitter on a phone map keeps hitting the same entry.
	 */
	private static final int KEY_DECIMALS = 4;

	/** Address keys that name a street, best first. */
	private static final List<String> ROAD_KEYS =
			List.of("road", "pedestrian", "footway", "residential", "path", "cycleway");

	/** Address keys that name a locality within a city. */
	private static final List<String> AREA_KEYS =
			List.of("neighbourhood", "suburb", "quarter", "city_district", "village", "hamlet");

	/** Address keys that name the settlement. */
	private static final List<String> CITY_KEYS =
			List.of("city", "town", "municipality", "county");

	private final GeocodingProperties props;
	private final RestClient http;
	private final ObjectMapper json = new ObjectMapper();

	/**
	 * One permit, fair queueing. Held across the upstream call so two requests
	 * can never be in flight at once, which is what makes the interval below an
	 * actual rate limit rather than a suggestion.
	 */
	private final Semaphore slot = new Semaphore(1, true);

	/** Guarded by {@link #slot}. */
	private long lastRequestAt;

	private final Map<String, CacheEntry> cache;

	private record CacheEntry(ReversePlace place, Instant storedAt) {
	}

	public NominatimClient(GeocodingProperties props) {
		this.props = props;

		// The millisecond overloads, not the Duration ones. `timeoutMs()` is
		// already an int, so wrapping it only to have Spring unwrap it added a
		// step — and `Duration.ofMillis` carries no nullness annotation, which
		// leaves static analysis unable to prove the argument is non-null.
		SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
		factory.setConnectTimeout(props.timeoutMs());
		factory.setReadTimeout(props.timeoutMs());
		this.http = RestClient.builder().requestFactory(factory).build();

		int capacity = props.cacheSize();
		this.cache = Collections.synchronizedMap(
				new LinkedHashMap<>(16, 0.75f, true) {
					@Override
					protected boolean removeEldestEntry(Map.Entry<String, CacheEntry> eldest) {
						return size() > capacity;
					}
				});
	}

	/**
	 * The place name at a coordinate.
	 *
	 * @return the place, or empty when the geocoder has no name for that point
	 * @throws GeocodingUnavailableException when the lookup could not be made
	 */
	public Optional<ReversePlace> reverse(double lat, double lng) {
		if (!props.enabled()) {
			throw new GeocodingUnavailableException("Reverse geocoding is disabled");
		}

		String key = cacheKey(lat, lng);
		CacheEntry cached = cache.get(key);
		if (cached != null) {
			if (Duration.between(cached.storedAt(), Instant.now()).toHours() < props.cacheHours()) {
				return Optional.ofNullable(cached.place());
			}
			cache.remove(key);
		}

		ReversePlace place = fetchRateLimited(lat, lng);
		// Negative answers are cached too. A point in the middle of a lake has no
		// road name however many times it is asked for, and re-asking spends the
		// one request per second that a different reporter needs.
		cache.put(key, new CacheEntry(place, Instant.now()));
		return Optional.ofNullable(place);
	}

	/** @return the place, or null when the geocoder has no name for the point */
	private ReversePlace fetchRateLimited(double lat, double lng) {
		boolean acquired;
		try {
			acquired = slot.tryAcquire(props.maxWaitMs(), TimeUnit.MILLISECONDS);
		} catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new GeocodingUnavailableException("Interrupted waiting for a geocoder slot", ex);
		}

		// Shedding load rather than queueing it. A reporter who waits four seconds
		// for a road name has been failed either way, and the picker degrades
		// gracefully — so it is better to say so at once than to hold a thread.
		if (!acquired) {
			throw new GeocodingUnavailableException("Geocoder is busy");
		}

		try {
			throttle();
			return request(lat, lng);
		} finally {
			lastRequestAt = System.currentTimeMillis();
			slot.release();
		}
	}

	/** Sleeps out whatever is left of the minimum interval since the last call. */
	private void throttle() {
		long since = System.currentTimeMillis() - lastRequestAt;
		long remaining = props.minIntervalMs() - since;
		if (remaining <= 0) {
			return;
		}
		try {
			Thread.sleep(remaining);
		} catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new GeocodingUnavailableException("Interrupted while rate limiting", ex);
		}
	}

	private ReversePlace request(double lat, double lng) {
		UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(props.baseUrl())
				.queryParam("format", "jsonv2")
				.queryParam("lat", lat)
				.queryParam("lon", lng)
				// Building level. Coarser loses the road, finer starts naming
				// individual house numbers that mean nothing to a reporter.
				.queryParam("zoom", 18)
				.queryParam("addressdetails", 1);

		if (props.email() != null && !props.email().isBlank()) {
			uri.queryParam("email", props.email());
		}

		String body;
		try {
			body = http.get()
					.uri(uri.build(true).toUri())
					.header("User-Agent", props.userAgent())
					.header("Accept-Language", "en")
					.retrieve()
					.body(String.class);
		} catch (RestClientException ex) {
			throw new GeocodingUnavailableException("Nominatim request failed", ex);
		}

		if (body == null || body.isBlank()) {
			throw new GeocodingUnavailableException("Nominatim returned an empty body");
		}

		try {
			JsonNode root = json.readTree(body);
			// "Unable to geocode" is a 200 with an error field, not an HTTP error.
			if (root.hasNonNull("error")) {
				return null;
			}
			return toPlace(root);
		} catch (GeocodingUnavailableException ex) {
			throw ex;
		} catch (Exception ex) {
			throw new GeocodingUnavailableException("Nominatim returned something unreadable", ex);
		}
	}

	private ReversePlace toPlace(JsonNode root) {
		JsonNode address = root.path("address");
		String road = firstOf(address, ROAD_KEYS);
		String area = firstOf(address, AREA_KEYS);
		String city = firstOf(address, CITY_KEYS);
		String displayName = text(root.path("display_name"));

		// Deliberately not display_name: that carries state, postcode and country,
		// which are noise in an app that only covers one city.
		List<String> parts = new ArrayList<>();
		for (String part : List.of(orEmpty(road), orEmpty(area), orEmpty(city))) {
			if (!part.isBlank() && !parts.contains(part)) {
				parts.add(part);
			}
		}

		String label = parts.isEmpty() ? displayName : String.join(", ", parts);
		if (label == null || label.isBlank()) {
			return null;
		}

		return new ReversePlace(label, road, area, city, displayName);
	}

	private String firstOf(JsonNode address, List<String> keys) {
		for (String key : keys) {
			String value = text(address.path(key));
			if (value != null && !value.isBlank()) {
				return value;
			}
		}
		return null;
	}

	private static String text(JsonNode node) {
		return node.isTextual() ? node.asText() : null;
	}

	private static String orEmpty(String value) {
		return value == null ? "" : value;
	}

	private static String cacheKey(double lat, double lng) {
		return String.format(Locale.ROOT, "%." + KEY_DECIMALS + "f,%." + KEY_DECIMALS + "f", lat, lng);
	}
}
