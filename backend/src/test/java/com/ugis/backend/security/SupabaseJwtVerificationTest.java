package com.ugis.backend.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Date;
import java.util.Objects;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.NonNull;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import com.ugis.backend.user.UserRepository;

/**
 * Verifies the accept/reject behaviour of Supabase JWT verification in
 * isolation, before anything real is gated behind it (Phase 7 — see
 * docs/AuthDesign.md and {@link SecurityConfig}).
 *
 * <p>Stands up a tiny in-process HTTP server serving a JWK Set — playing the
 * part of {@code https://<ref>.supabase.co/auth/v1/.well-known/jwks.json} —
 * and points {@code app.supabase.jwks-url}/{@code app.supabase.url} at it via
 * {@link DynamicPropertySource}, so the real {@link SecurityConfig}'s
 * {@code JwtDecoder} bean fetches and verifies against it exactly as it
 * would against Supabase. Tokens are hand-signed with Nimbus (already a
 * transitive dependency of {@code spring-boot-starter-oauth2-resource-server},
 * so no test-only dependency is needed) rather than obtained from a real
 * Supabase project, which is what makes the expired/tampered/wrong-key cases
 * reproducible on demand.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SupabaseJwtVerificationTest {

	private static final UUID TEST_SUBJECT = UUID.fromString("11111111-1111-1111-1111-111111111111");

	private static HttpServer jwksServer;
	private static RSAKey signingKey;
	private static RSAKey unpublishedKey;
	private static String issuer;

	@DynamicPropertySource
	static void supabaseProperties(DynamicPropertyRegistry registry) throws Exception {
		signingKey = new RSAKeyGenerator(2048).keyID("test-key-1").generate();
		unpublishedKey = new RSAKeyGenerator(2048).keyID("unpublished-key-1").generate();

		JWKSet published = new JWKSet(signingKey.toPublicJWK());
		jwksServer = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
		jwksServer.createContext("/jwks", exchange -> {
			byte[] body = published.toString().getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(200, body.length);
			try (OutputStream os = exchange.getResponseBody()) {
				os.write(body);
			}
		});
		jwksServer.start();

		String base = "http://localhost:" + jwksServer.getAddress().getPort();
		issuer = base + "/auth/v1";
		registry.add("app.supabase.url", () -> base + "/");
		registry.add("app.supabase.jwks-url", () -> base + "/jwks");
	}

	@AfterAll
	static void stopJwksServer() {
		if (jwksServer != null) {
			jwksServer.stop(0);
		}
	}

	@LocalServerPort
	private int port;

	@Autowired
	private TestRestTemplate rest;

	@Autowired
	private UserRepository users;

	/**
	 * A real HTTP round-trip through {@code TestRestTemplate} runs the server
	 * side on its own thread, so {@code @Transactional} test rollback (the
	 * usual discipline — see {@code AbstractIntegrationTest}) does not apply
	 * here: whatever account {@code SupabaseJwtAuthenticationConverter}
	 * creates during a successful call actually commits. Only
	 * {@link #validSupabaseIssuedTokenIsAccepted()} ever authenticates
	 * successfully, so this is a no-op for every other test.
	 */
	@AfterEach
	void deleteAnyAccountThisTestCreated() {
		users.findBySupabaseUid(TEST_SUBJECT).ifPresent(account -> users.delete(Objects.requireNonNull(account)));
	}

	@Test
	void validSupabaseIssuedTokenIsAccepted() throws Exception {
		String token = sign(signingKey, issuer, Instant.now().plus(5, ChronoUnit.MINUTES));

		ResponseEntity<String> response = callPing(token);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(response.getBody()).contains("11111111-1111-1111-1111-111111111111");
	}

	@Test
	void missingTokenIsRejected() {
		ResponseEntity<String> response = rest.getForEntity(pingUrl(), String.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void expiredTokenIsRejected() throws Exception {
		String token = sign(signingKey, issuer, Instant.now().minus(5, ChronoUnit.MINUTES));

		assertThat(callPing(token).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void tokenSignedByAKeyNotInSupabasesJwksIsRejected() throws Exception {
		// Same claims, same shape — signed with a key Supabase never
		// published. If this were accepted, any holder of any RSA key could
		// mint a token for any user.
		String token = sign(unpublishedKey, issuer, Instant.now().plus(5, ChronoUnit.MINUTES));

		assertThat(callPing(token).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void tokenWithTheWrongIssuerIsRejected() throws Exception {
		String token = sign(signingKey, "https://not-our-supabase-project.example.com/auth/v1",
				Instant.now().plus(5, ChronoUnit.MINUTES));

		assertThat(callPing(token).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void tokenWithClaimsAlteredAfterSigningIsRejected() throws Exception {
		String valid = sign(signingKey, issuer, Instant.now().plus(5, ChronoUnit.MINUTES));
		String tampered = tamperWithoutResigning(valid);

		assertThat(callPing(tampered).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	private ResponseEntity<String> callPing(@NonNull String token) {
		HttpHeaders headers = new HttpHeaders();
		headers.setBearerAuth(token);
		return rest.exchange(pingUrl(), HttpMethod.GET, new HttpEntity<>(headers), String.class);
	}

	private String pingUrl() {
		return "http://localhost:" + port + "/api/auth/ping";
	}

	// @NonNull because SignedJWT.serialize() never returns null for a
	// successfully signed token — the only way out of this method otherwise is
	// the declared exception.
	@NonNull
	private static String sign(RSAKey key, String issuerClaim, Instant expiry) throws Exception {
		JWTClaimsSet claims = new JWTClaimsSet.Builder()
				.subject("11111111-1111-1111-1111-111111111111")
				.issuer(issuerClaim)
				.issueTime(Date.from(Instant.now()))
				.expirationTime(Date.from(expiry))
				.build();
		SignedJWT jwt = new SignedJWT(
				new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(), claims);
		jwt.sign(new RSASSASigner(key));
		return Objects.requireNonNull(jwt.serialize());
	}

	/**
	 * The textbook tamper attack: change a claim in an already-signed token
	 * without re-signing it, and keep the original signature attached. A
	 * decoder that only checked the token's shape (and not the signature
	 * against the modified payload) would wrongly accept this.
	 */
	// @NonNull because string concatenation with `+` can never produce a null
	// reference in Java, whatever the operands are.
	@NonNull
	private static String tamperWithoutResigning(String token) {
		String[] parts = token.split("\\.");
		String payloadJson = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
		String tamperedJson = payloadJson.replace(
				"11111111-1111-1111-1111-111111111111", "99999999-9999-9999-9999-999999999999");
		String tamperedPayload = Base64.getUrlEncoder().withoutPadding()
				.encodeToString(tamperedJson.getBytes(StandardCharsets.UTF_8));
		return parts[0] + "." + tamperedPayload + "." + parts[2];
	}
}
