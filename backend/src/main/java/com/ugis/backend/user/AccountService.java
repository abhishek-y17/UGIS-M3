package com.ugis.backend.user;

import java.util.Map;
import java.util.UUID;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;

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
	private final UsernamePolicy usernames;

	public AccountService(UserRepository users, UsernamePolicy usernames) {
		this.users = users;
		this.usernames = usernames;
	}

	public User findOrCreate(Jwt jwt) {
		UUID supabaseUid = UUID.fromString(jwt.getSubject());
		return users.findBySupabaseUid(supabaseUid)
				.orElseGet(() -> createAccount(supabaseUid, jwt));
	}

	/**
	 * The frontend fires several authenticated requests in parallel right after
	 * login, so two can both miss in {@link #findOrCreate} before either has
	 * inserted. Each repository call here runs in its own transaction (no
	 * class-level {@code @Transactional}), so the loser's insert fails cleanly
	 * against the winner's already-committed row instead of aborting a shared
	 * transaction — it just re-reads the row the winner created.
	 */
	private User createAccount(UUID supabaseUid, Jwt jwt) {
		try {
			String email = email(jwt);
			UsernamePolicy.UsernameCandidate username = username(jwt, email);
			return users.save(new User(supabaseUid, email, name(jwt), username.username(), username.normalized()));
		} catch (DataIntegrityViolationException e) {
			return users.findBySupabaseUid(supabaseUid).orElseThrow(() -> e);
		}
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

	private UsernamePolicy.UsernameCandidate username(Jwt jwt, String email) {
		Map<String, Object> metadata = jwt.getClaimAsMap("user_metadata");
		if (metadata != null) {
			String fromMetadata = asNonBlankString(metadata.get("username"));
			if (fromMetadata != null) {
				UsernamePolicy.UsernameCandidate candidate = usernames.requireUsable(fromMetadata);
				if (users.existsByUsernameNormalized(candidate.normalized())) {
					throw new com.ugis.backend.common.ConflictException("Username is already taken.");
				}
				return candidate;
			}
		}
		return generatedUsername(email);
	}

	private UsernamePolicy.UsernameCandidate generatedUsername(String email) {
		String local = email;
		int at = email.indexOf('@');
		if (at > 0) {
			local = email.substring(0, at);
		}
		String base = local.toLowerCase(java.util.Locale.ROOT)
				.replaceAll("[^a-z0-9_]", "_")
				.replaceAll("_+", "_")
				.replaceAll("^_+|_+$", "");
		if (base.length() < UsernamePolicy.MIN_LENGTH) {
			base = "user_" + base;
		}
		if (base.length() > UsernamePolicy.MAX_LENGTH) {
			base = base.substring(0, UsernamePolicy.MAX_LENGTH);
		}
		if (!usernames.check(base).usable()) {
			base = "spotix_user";
		}

		for (int i = 0; i < 100; i++) {
			String suffix = i == 0 ? "" : "_" + i;
			int maxBase = UsernamePolicy.MAX_LENGTH - suffix.length();
			String candidate = base.length() > maxBase ? base.substring(0, maxBase) + suffix : base + suffix;
			UsernamePolicy.UsernameCandidate checked = usernames.check(candidate);
			if (checked.usable() && !users.existsByUsernameNormalized(checked.normalized())) {
				return checked;
			}
		}
		throw new IllegalStateException("Could not generate a unique username");
	}

	private static String asNonBlankString(Object value) {
		return (value instanceof String s && !s.isBlank()) ? s : null;
	}
}
