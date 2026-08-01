package com.ugis.backend.complaint;

import java.security.SecureRandom;

import org.springframework.stereotype.Component;

/**
 * Generates the short code a citizen quotes to track their report, e.g.
 * {@code BLR-7F3K2Q}.
 *
 * <p>The alphabet deliberately omits I, L, O, U, 0 and 1 so a code read off a
 * phone screen or repeated over the phone can't be mistyped.
 */
@Component
public class TrackingIdGenerator {

	private static final String ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
	private static final String PREFIX = "BLR-";
	private static final int LENGTH = 6;

	private final SecureRandom random = new SecureRandom();

	public String generate() {
		StringBuilder sb = new StringBuilder(PREFIX.length() + LENGTH);
		sb.append(PREFIX);
		for (int i = 0; i < LENGTH; i++) {
			sb.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
		}
		return sb.toString();
	}
}
