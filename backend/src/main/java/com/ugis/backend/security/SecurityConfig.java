package com.ugis.backend.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Supabase JWT verification as an OAuth2 resource server, and the access
 * rules it enforces (Phase 7 — see docs/AuthDesign.md).
 *
 * <p>Three tiers, matching the design doc's "viewing is public, doing is
 * authenticated" principle:
 * <ul>
 * <li><b>Public</b> — everything not listed below: the map, hotspots,
 * browsing/tracking reports, the leaderboard. Unauthenticated by design, not
 * by omission.
 * <li><b>Authenticated</b> — submitting a report, attaching its photo,
 * accepting/owning a cleanup, and reading one's own profile.
 * <li><b>Admin</b> ({@code ROLE_ADMIN}, granted by
 * {@link SupabaseJwtAuthenticationConverter}) — {@code /api/admin/**}, the
 * cleanup verification queue. This replaces the old shared
 * {@code X-Admin-Key}, which no longer exists anywhere in this codebase.
 * </ul>
 *
 * <p>CSRF is off (there is no session or cookie to forge: every request is
 * either public or carries its own bearer token) and CORS still defers to
 * {@code WebConfig}'s {@code WebMvcConfigurer} mappings via
 * {@link HttpSecurity#cors}.
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

	/**
	 * A syntactically valid but unreachable JWKS URL, used only when
	 * {@code SUPABASE_JWKS_URL} isn't set.
	 *
	 * <p>Spring Security resolves the {@link JwtDecoder} bean while building
	 * the filter chain at application startup, so it must exist
	 * unconditionally — including for a fresh clone with no Supabase project
	 * configured yet, and for the rest of this test suite, which never sets
	 * these properties. Falling back to a real (if fake) URL keeps startup
	 * safe; the only way to ever reach it is to actually call
	 * {@code /api/auth/ping} without Supabase configured, which then fails
	 * closed with a 401 instead of crashing the app.
	 */
	private static final String UNCONFIGURED_JWKS_URL =
			"https://supabase-not-configured.invalid/auth/v1/.well-known/jwks.json";

	@Bean
	SecurityFilterChain securityFilterChain(HttpSecurity http, SupabaseJwtAuthenticationConverter authConverter)
			throws Exception {
		http
				.csrf(csrf -> csrf.disable())
				.cors(Customizer.withDefaults())
				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.authorizeHttpRequests(auth -> auth
						.requestMatchers("/api/admin/**").hasRole("ADMIN")
						.requestMatchers("/api/auth/ping", "/api/profile", "/api/points/me").authenticated()
						.requestMatchers(HttpMethod.GET, "/api/complaints/mine").authenticated()
						.requestMatchers(HttpMethod.GET, "/api/cleanups/mine").authenticated()
						.requestMatchers(HttpMethod.POST, "/api/complaints").authenticated()
						.requestMatchers(HttpMethod.POST, "/api/complaints/*/photo").authenticated()
						.requestMatchers(HttpMethod.POST, "/api/complaints/*/cleanup/accept").authenticated()
						.requestMatchers(HttpMethod.POST, "/api/complaints/*/cleanup/apply").authenticated()
						.requestMatchers(HttpMethod.POST, "/api/complaints/*/cleanup/participants/**").authenticated()
						.requestMatchers(HttpMethod.POST, "/api/complaints/*/cleanup/proof").authenticated()
						.anyRequest().permitAll())
				.oauth2ResourceServer(oauth2 -> oauth2.jwt(jwt -> jwt.jwtAuthenticationConverter(authConverter)));
		return http.build();
	}

	/**
	 * Verifies a token's signature against Supabase's published public keys
	 * (asymmetric RS256/ES256 — the legacy shared HS256 secret is never used),
	 * then its issuer and expiry.
	 */
	@Bean
	JwtDecoder jwtDecoder(SupabaseProperties supabase) {
		String jwksUrl = blankToNull(supabase.jwksUrl());
		NimbusJwtDecoder decoder = NimbusJwtDecoder
				.withJwkSetUri(jwksUrl == null ? UNCONFIGURED_JWKS_URL : jwksUrl)
				.jwsAlgorithms(algorithms -> {
					algorithms.add(SignatureAlgorithm.RS256);
					algorithms.add(SignatureAlgorithm.ES256);
				})
				.build();

		String issuer = supabase.issuer();
		OAuth2TokenValidator<Jwt> validator = (issuer == null)
				? JwtValidators.createDefault()
				: JwtValidators.createDefaultWithIssuer(issuer);
		decoder.setJwtValidator(validator);
		return decoder;
	}

	private static String blankToNull(String value) {
		return (value == null || value.isBlank()) ? null : value;
	}
}
