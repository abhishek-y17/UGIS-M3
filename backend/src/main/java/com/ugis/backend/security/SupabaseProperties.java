package com.ugis.backend.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where to fetch Supabase's public signing keys, and the issuer every token
 * it signs carries (Phase 7 — see docs/AuthDesign.md).
 *
 * <p>Supabase now signs with an asymmetric key pair (ES256/RS256), not the
 * legacy shared HS256 secret, so verification here is "fetch the public key
 * from Supabase and check the signature against it" — never a secret the
 * backend holds.
 *
 * @param url     the project's base URL (e.g. {@code https://<ref>.supabase.co}),
 *                env var {@code SUPABASE_URL}. Used only to derive
 *                {@link #issuer()} — Supabase always stamps
 *                {@code <url>/auth/v1} into the {@code iss} claim of every
 *                token it signs.
 * @param jwksUrl the JWKS endpoint publishing those public keys, env var
 *                {@code SUPABASE_JWKS_URL} (e.g.
 *                {@code https://<ref>.supabase.co/auth/v1/.well-known/jwks.json})
 */
@ConfigurationProperties(prefix = "app.supabase")
public record SupabaseProperties(String url, String jwksUrl) {

	/** The {@code iss} claim Supabase stamps into its tokens, or null if {@link #url} isn't set. */
	public String issuer() {
		if (url == null || url.isBlank()) {
			return null;
		}
		return url.trim().replaceFirst("/+$", "") + "/auth/v1";
	}
}
