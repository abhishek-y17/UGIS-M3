package com.ugis.backend.geocode;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.lang.NonNull;

/**
 * Settings for reverse geocoding against Nominatim (OSM).
 *
 * @param enabled       turn the upstream call off entirely; the picker then
 *                      falls back to coordinates plus ward, which is the same
 *                      path taken when Nominatim is unreachable
 * @param baseUrl       reverse-geocode endpoint
 * @param userAgent     Nominatim's usage policy requires a descriptive
 *                      identifier; unidentified traffic gets blocked
 * @param email         optional contact, sent as the {@code email} parameter so
 *                      OSM can reach us before blocking rather than after
 * @param minIntervalMs floor on the gap between two outbound requests
 * @param maxWaitMs     how long a request will queue for its turn before giving
 *                      up and letting the caller degrade
 * @param timeoutMs     connect and read timeout for the upstream call
 * @param cacheSize     most recent lookups held in memory
 * @param cacheHours    how long a cached result stays fresh
 *
 * <p>{@code baseUrl} and {@code userAgent} are marked non-null because the
 * compact constructor substitutes a default for null or blank, so they cannot
 * come out null — and saying so is what lets callers hand them straight to APIs
 * that require a non-null argument. {@code email} is left unmarked because it
 * is legitimately optional.
 */
@ConfigurationProperties(prefix = "app.geocoding")
public record GeocodingProperties(
		boolean enabled,
		@NonNull String baseUrl,
		@NonNull String userAgent,
		String email,
		long minIntervalMs,
		long maxWaitMs,
		int timeoutMs,
		int cacheSize,
		int cacheHours) {

	public GeocodingProperties {
		if (baseUrl == null || baseUrl.isBlank()) {
			baseUrl = "https://nominatim.openstreetmap.org/reverse";
		}
		if (userAgent == null || userAgent.isBlank()) {
			userAgent = "UGIS-M3/0.1 (civic issue reporting, Bengaluru)";
		}
		// The published policy is one request per second. The extra 100 ms is
		// slack for clock granularity, so a burst cannot round down to 999 ms.
		if (minIntervalMs <= 0) {
			minIntervalMs = 1100;
		}
		if (maxWaitMs <= 0) {
			maxWaitMs = 1500;
		}
		if (timeoutMs <= 0) {
			timeoutMs = 4000;
		}
		if (cacheSize <= 0) {
			cacheSize = 5000;
		}
		if (cacheHours <= 0) {
			cacheHours = 24;
		}
	}
}
