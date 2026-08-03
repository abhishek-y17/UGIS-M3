package com.ugis.backend.geocode;

/**
 * The geocoder could not be reached, timed out, or refused us.
 *
 * <p>Distinct from "no result for this point", which is a successful lookup with
 * an empty answer. The picker treats both the same way — coordinates and ward
 * still stand on their own — but only this one is worth logging.
 */
public class GeocodingUnavailableException extends RuntimeException {

	public GeocodingUnavailableException(String message, Throwable cause) {
		super(message, cause);
	}

	public GeocodingUnavailableException(String message) {
		super(message);
	}
}
