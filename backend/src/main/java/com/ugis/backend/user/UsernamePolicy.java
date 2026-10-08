package com.ugis.backend.user;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.ugis.backend.common.BadRequestException;

@Component
public class UsernamePolicy {

	public static final int MIN_LENGTH = 4;
	public static final int MAX_LENGTH = 24;

	private static final Pattern ALLOWED = Pattern.compile("^[A-Za-z0-9_]+$");
	private static final Set<String> BLOCKED = Set.of(
			"fuck",
			"fucker",
			"fucking",
			"shit",
			"bitch",
			"bastard",
			"asshole",
			"cunt",
			"dick",
			"pussy",
			"slut",
			"whore",
			"nigger",
			"nigga",
			"chutiya",
			"chutia",
			"madarchod",
			"bhenchod",
			"behenchod",
			"bsdk",
			"bhosdike",
			"lund",
			"gandu",
			"randi");

	public UsernameCandidate check(String value) {
		String username = stripAt(value);
		String normalized = username.toLowerCase(Locale.ROOT);

		if (username.length() < MIN_LENGTH || username.length() > MAX_LENGTH) {
			return UsernameCandidate.invalid(username, normalized,
					"Use " + MIN_LENGTH + "-" + MAX_LENGTH + " characters.");
		}
		if (!ALLOWED.matcher(username).matches()) {
			return UsernameCandidate.invalid(username, normalized,
					"Use only letters, numbers, and underscores.");
		}
		if (isBlocked(normalized)) {
			return UsernameCandidate.blocked(username, normalized);
		}
		return UsernameCandidate.valid(username, normalized);
	}

	public UsernameCandidate requireUsable(String value) {
		UsernameCandidate candidate = check(value);
		if (!candidate.usable()) {
			throw new BadRequestException(candidate.message());
		}
		return candidate;
	}

	private static boolean isBlocked(String normalized) {
		String compact = normalized.replace("_", "");
		for (String word : BLOCKED) {
			if (compact.contains(word)) {
				return true;
			}
		}
		return false;
	}

	private static String stripAt(String value) {
		String trimmed = value == null ? "" : value.trim();
		return trimmed.startsWith("@") ? trimmed.substring(1) : trimmed;
	}

	public record UsernameCandidate(
			String username,
			String normalized,
			boolean usable,
			boolean blocked,
			String message) {

		static UsernameCandidate valid(String username, String normalized) {
			return new UsernameCandidate(username, normalized, true, false, "Username is available.");
		}

		static UsernameCandidate invalid(String username, String normalized, String message) {
			return new UsernameCandidate(username, normalized, false, false, message);
		}

		static UsernameCandidate blocked(String username, String normalized) {
			return new UsernameCandidate(username, normalized, false, true, "This username can't be used.");
		}
	}
}
