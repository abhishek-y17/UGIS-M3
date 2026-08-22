package com.ugis.backend.user;

import java.util.Map;
import java.util.UUID;

import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Resolves the local account for an authenticated Supabase identity, creating
 * it on first sight (Phase 7 — see docs/AuthDesign.md).
 *
 * <p>This is the sanctioned account-creation path that replaces every old
 * silent {@code findByPhone().orElseGet(save(new User))} pattern
 * ({@code ComplaintService}, {@code CleanupService}): those created a row
 * from a typed, unverified phone number with no login behind it; this one
 * only ever runs for a request that already carries a token Supabase itself
 * signed, so "an account was created" and "someone actually authenticated"
 * are now the same event.
 *
 * <p>Called from {@code SupabaseJwtAuthenticationConverter} on every
 * authenticated request (needed there anyway, to look up the account's role),
 * which is what makes account creation happen automatically on a new user's
 * first authenticated call rather than needing its own separate signup
 * endpoint.
 */
@Service
public class AccountService {

	private final UserRepository users;

	public AccountService(UserRepository users) {
		this.users = users;
	}

	@Transactional
	public User findOrCreate(Jwt jwt) {
		UUID supabaseUid = UUID.fromString(jwt.getSubject());
		return users.findBySupabaseUid(supabaseUid)
				.orElseGet(() -> users.save(new User(supabaseUid, email(jwt), name(jwt))));
	}

	/**
	 * Supabase always sets {@code email} for both v1 login methods (typed
	 * directly for email+password, supplied by Google for social login), so a
	 * missing claim never happens in practice — the fallback exists only so a
	 * malformed token can't produce a null that trips the column's NOT NULL
	 * constraint with a confusing database error instead of a clear one.
	 */
	private static String email(Jwt jwt) {
		String email = jwt.getClaimAsString("email");
		return (email == null || email.isBlank()) ? jwt.getSubject() + "@unknown.local" : email;
	}

	/**
	 * Google login populates {@code user_metadata.full_name}; email+password
	 * signup populates nothing here unless the frontend sets it explicitly, so
	 * this falls back to the local part of the email rather than leaving the
	 * NOT NULL {@code name} column with nothing meaningful to store.
	 */
	private static String name(Jwt jwt) {
		Map<String, Object> metadata = jwt.getClaimAsMap("user_metadata");
		if (metadata != null) {
			String fullName = asNonBlankString(metadata.get("full_name"));
			if (fullName != null) {
				return fullName;
			}
			String name = asNonBlankString(metadata.get("name"));
			if (name != null) {
				return name;
			}
		}
		String email = email(jwt);
		int at = email.indexOf('@');
		return at > 0 ? email.substring(0, at) : email;
	}

	private static String asNonBlankString(Object value) {
		return (value instanceof String s && !s.isBlank()) ? s : null;
	}
}
