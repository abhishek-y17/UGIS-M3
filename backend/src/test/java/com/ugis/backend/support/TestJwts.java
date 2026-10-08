package com.ugis.backend.support;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Builds an already-decoded {@link Jwt} directly, for tests that need an
 * authenticated caller but aren't testing verification itself — that's
 * {@code SupabaseJwtVerificationTest}'s job. A {@link Jwt} is just a claims
 * holder once decoded, so constructing one by hand here is the correct way to
 * drive service- and controller-layer code with "some authenticated user",
 * without a real Supabase project or a signed token in the loop.
 */
public final class TestJwts {

	private TestJwts() {
	}

	public static Jwt of(UUID subject, String email) {
		return Jwt.withTokenValue("test-token")
				.header("alg", "none")
				.subject(subject.toString())
				.claim("email", email)
				.issuedAt(Instant.now())
				.expiresAt(Instant.now().plusSeconds(3600))
				.build();
	}

	/**
	 * Same as {@link #of(UUID, String)}, plus {@code user_metadata.full_name} —
	 * the claim {@code AccountService} reads for the account's display name,
	 * mirroring what Google login actually populates. Needed by any test that
	 * asserts on a leaderboard/profile name rather than just an account's
	 * existence.
	 */
	public static Jwt of(UUID subject, String email, String name) {
		return Jwt.withTokenValue("test-token")
				.header("alg", "none")
				.subject(subject.toString())
				.claim("email", email)
				.claim("user_metadata", Map.of("full_name", name))
				.issuedAt(Instant.now())
				.expiresAt(Instant.now().plusSeconds(3600))
				.build();
	}

	public static Jwt of(UUID subject, String email, String name, String username) {
		return Jwt.withTokenValue("test-token")
				.header("alg", "none")
				.subject(subject.toString())
				.claim("email", email)
				.claim("user_metadata", Map.of("full_name", name, "username", username))
				.issuedAt(Instant.now())
				.expiresAt(Instant.now().plusSeconds(3600))
				.build();
	}

	/** A fresh, never-before-seen account each call — most tests want this. */
	public static Jwt newUser() {
		UUID id = UUID.randomUUID();
		return of(id, "test-" + id + "@example.test");
	}
}
