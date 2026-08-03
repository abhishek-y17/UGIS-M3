package com.ugis.backend.geocode;

/**
 * A human-readable place name for a coordinate.
 *
 * @param label       short form for display — "MG Road, Ashok Nagar, Bengaluru"
 * @param road        street, where the point is on one
 * @param area        locality, suburb or neighbourhood
 * @param city        city or town
 * @param displayName Nominatim's full string, kept for the title attribute
 */
public record ReversePlace(
		String label,
		String road,
		String area,
		String city,
		String displayName) {
}
