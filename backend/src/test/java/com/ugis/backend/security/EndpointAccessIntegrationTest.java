package com.ugis.backend.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.lang.NonNull;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import com.ugis.backend.complaint.ComplaintRepository;
import com.ugis.backend.storage.PhotoStorage;
import com.ugis.backend.points.PointsAction;
import com.ugis.backend.points.PointsLedger;
import com.ugis.backend.points.PointsLedgerRepository;
import com.ugis.backend.user.User;
import com.ugis.backend.user.UserRepository;
import com.ugis.backend.user.UserRole;

/**
 * Roadmap Phase 7, Stage 4 — the access-control matrix, proven at the HTTP
 * layer against the real filter chain: public endpoints need no token,
 * authenticated ones reject a missing token with 401, admin ones reject a
 * valid-but-non-admin token with 403 and accept an admin one with 200, and a
 * new Supabase identity gets exactly one local account on its first
 * authenticated call.
 *
 * <p>The admin/non-admin distinction is the one that matters most here: it
 * is deliberately tested by calling {@code /api/admin/cleanups/pending}
 * directly over real HTTP with a real, validly-signed non-admin token — not
 * by inspecting frontend routing — because a role check that only lives in
 * the UI is not a role check. See {@link SecurityConfig} and
 * {@link SupabaseJwtAuthenticationConverter}: {@code ROLE_ADMIN} is granted
 * from a database column read fresh on every request, never from anything
 * the caller supplies, so there is nothing a client could send to forge it.
 *
 * <p>Same JWKS-mock-server shape as {@code SupabaseJwtVerificationTest} —
 * kept separate rather than shared, since that class is about verification
 * mechanics and this one is about authorization outcomes; duplicating ~20
 * lines of setup is cheaper here than coupling two independently-evolving
 * test concerns.
 *
 * <p>A real HTTP round-trip runs the server side on its own thread, so
 * {@code @Transactional} test rollback doesn't reach it (see
 * {@code AbstractIntegrationTest}) — every account this test causes to be
 * created is deleted by exact {@code supabase_uid} in {@link #cleanUp()}.
 * No {@code TRUNCATE} anywhere: only targeted, single-row deletes.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EndpointAccessIntegrationTest {

	private static HttpServer jwksServer;
	private static RSAKey signingKey;
	private static String issuer;

	@DynamicPropertySource
	static void supabaseProperties(DynamicPropertyRegistry registry) throws Exception {
		signingKey = new RSAKeyGenerator(2048).keyID("access-test-key").generate();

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
		registry.add("app.supabase.url", () -> base);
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

	/**
	 * Report create stores a photo in the same transaction now. This suite is
	 * about who may call an endpoint, not image handling, so storage is mocked
	 * to a fixed URL rather than run for real.
	 */
	@MockitoBean
	private PhotoStorage photoStorage;

	@BeforeEach
	void stubPhotoStorage() {
		lenient().when(photoStorage.store(any())).thenReturn("/uploads/test/report.jpg");
	}

	@Autowired
	private UserRepository users;

	@Autowired
	private ComplaintRepository complaints;

	@Autowired
	private PointsLedgerRepository ledger;

	/** Every supabase_uid this test creates or pre-seeds an account for, deleted by exact id afterward. */
	private final List<UUID> createdAccounts = new ArrayList<>();

	/** Every complaint this test creates over real HTTP, deleted by exact id afterward. */
	private final List<String> createdComplaintTrackingIds = new ArrayList<>();

	/** Every points_ledger row this test inserts directly, deleted by exact id afterward. */
	private final List<UUID> createdLedgerIds = new ArrayList<>();

	@AfterEach
	void cleanUp() {
		// Order matters: ledger rows and complaints first (children), accounts
		// last (parent) — never a blanket delete, always the exact ids this test
		// itself created. No TRUNCATE anywhere — see the V5 incident in
		// docs/PROCESS.md for why that rule is now permanent.
		for (UUID id : createdLedgerIds) {
			ledger.findById(Objects.requireNonNull(id)).ifPresent(row -> ledger.delete(Objects.requireNonNull(row)));
		}
		createdLedgerIds.clear();
		for (String trackingId : createdComplaintTrackingIds) {
			complaints.findByTrackingId(trackingId).ifPresent(complaints::delete);
		}
		createdComplaintTrackingIds.clear();
		for (UUID uid : createdAccounts) {
			users.findBySupabaseUid(uid).ifPresent(users::delete);
		}
		createdAccounts.clear();
	}

	// ---------------------------------------------------------------
	// Public endpoints — no token required
	// ---------------------------------------------------------------

	@Test
	void mapGeojsonIsPublic() {
		assertThat(get("/api/complaints/geojson", null).getStatusCode()).isEqualTo(HttpStatus.OK);
	}

	@Test
	void hotspotsArePublic() {
		assertThat(get("/api/complaints/hotspots", null).getStatusCode()).isEqualTo(HttpStatus.OK);
	}

	@Test
	void browseListIsPublic() {
		assertThat(get("/api/complaints", null).getStatusCode()).isEqualTo(HttpStatus.OK);
	}

	@Test
	void trackingAReportIsPublic() {
		// A made-up tracking id reaches the controller and 404s rather than
		// being turned away at the security layer with 401 — proof it's on
		// the public side of the filter chain.
		assertThat(get("/api/complaints/BLR-NOSUCH1", null).getStatusCode())
				.isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void leaderboardIsPublic() {
		assertThat(get("/api/leaderboard", null).getStatusCode()).isEqualTo(HttpStatus.OK);
	}

	// ---------------------------------------------------------------
	// Authenticated endpoints — reject a missing token with 401
	// ---------------------------------------------------------------

	@Test
	void submittingAReportRequiresAuth() {
		assertThat(post("/api/complaints", null, "{}").getStatusCode())
				.isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void acceptingACleanupRequiresAuth() {
		assertThat(post("/api/complaints/BLR-NOSUCH1/cleanup/accept", null, "{}").getStatusCode())
				.isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void submittingCleanupProofRequiresAuth() {
		assertThat(post("/api/complaints/BLR-NOSUCH1/cleanup/proof", null, null).getStatusCode())
				.isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void ownProfileRequiresAuth() {
		assertThat(get("/api/profile", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void ownPointsRequireAuth() {
		assertThat(get("/api/points/me", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	// ---------------------------------------------------------------
	// Admin vs non-admin — enforced on the backend, not the frontend
	// ---------------------------------------------------------------

	@Test
	void aValidNonAdminTokenIsRejectedByAnAdminEndpointWith403() throws Exception {
		UUID subject = UUID.randomUUID();
		createdAccounts.add(subject);
		String token = sign(subject, "not-an-admin@example.test", Instant.now().plus(5, ChronoUnit.MINUTES));

		// The first call also provisions this as an ordinary USER account —
		// exactly the account-creation path under test separately below.
		ResponseEntity<String> response = get("/api/admin/cleanups/pending", token);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
		assertThat(users.findBySupabaseUid(subject)).hasValueSatisfying(
				account -> assertThat(account.getRole()).isEqualTo(UserRole.USER));
	}

	@Test
	void aValidAdminTokenIsAcceptedByAnAdminEndpointWith200() throws Exception {
		UUID subject = UUID.randomUUID();
		createdAccounts.add(subject);
		// Pre-seeded exactly the way scripts/create-admin-account.mjs links a
		// real admin: the local ADMIN-role row already exists before the
		// first authenticated call, so the converter finds it rather than
		// provisioning a fresh USER.
		User admin = new User(subject, "admin-under-test@example.test", "Test Admin");
		admin.setRole(UserRole.ADMIN);
		users.save(admin);
		String token = sign(subject, "admin-under-test@example.test", Instant.now().plus(5, ChronoUnit.MINUTES));

		ResponseEntity<String> response = get("/api/admin/cleanups/pending", token);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
	}

	@Test
	void missingTokenIsRejectedByAnAdminEndpointWith401() {
		// Distinct from the 403 case above: no identity at all is a 401
		// (who are you), a real identity without the role is a 403 (I know
		// who you are, and it isn't enough).
		assertThat(get("/api/admin/cleanups/pending", null).getStatusCode())
				.isEqualTo(HttpStatus.UNAUTHORIZED);
	}

	// ---------------------------------------------------------------
	// Account created on first authenticated request
	// ---------------------------------------------------------------

	@Test
	void aNewSupabaseIdentityGetsExactlyOneAccountOnFirstAuthenticatedRequest() throws Exception {
		UUID subject = UUID.randomUUID();
		createdAccounts.add(subject);
		assertThat(users.findBySupabaseUid(subject)).isEmpty();

		String token = sign(subject, "first-login@example.test", Instant.now().plus(5, ChronoUnit.MINUTES));

		ResponseEntity<String> first = get("/api/profile", token);
		assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);

		User created = users.findBySupabaseUid(subject).orElseThrow();
		assertThat(created.getEmail()).isEqualTo("first-login@example.test");
		assertThat(created.getRole()).isEqualTo(UserRole.USER);

		// A second authenticated call for the same identity must not create
		// a second row.
		ResponseEntity<String> second = get("/api/profile", token);
		assertThat(second.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(users.findBySupabaseUid(subject)).hasValueSatisfying(
				account -> assertThat(account.getId()).isEqualTo(created.getId()));
	}

	@Test
	void ownPointsReturnTheAuthenticatedUsersTotalAndTier() throws Exception {
		UUID subject = UUID.randomUUID();
		createdAccounts.add(subject);
		User citizen = users.save(new User(subject, "points-me@example.test", "Points Me"));

		PointsLedger first = ledger.save(PointsLedger.award(
				citizen.getId(), PointsAction.REPORT_SUBMITTED, null));
		PointsLedger second = ledger.save(PointsLedger.award(
				citizen.getId(), PointsAction.ISSUE_RESOLVED, null));
		createdLedgerIds.add(first.getId());
		createdLedgerIds.add(second.getId());

		String token = sign(subject, "points-me@example.test", Instant.now().plus(5, ChronoUnit.MINUTES));
		ResponseEntity<String> response = get("/api/points/me", token);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(response.getBody()).contains("\"totalPoints\":40");
		assertThat(response.getBody()).contains("\"tier\":\"ROOKIE\"");
	}

	// ---------------------------------------------------------------
	// Admin is verify-only — a real-device bug fix (see BUGS_AND_FIXES.md).
	// Admin both doing and judging the work is a conflict of interest, so it
	// is enforced here on the backend, not merely hidden in the UI: a valid
	// admin token calling these endpoints directly is rejected regardless of
	// what any client sends.
	// ---------------------------------------------------------------

	@Test
	void aValidAdminTokenIsRejectedWhenSubmittingAReportWith403() throws Exception {
		UUID subject = UUID.randomUUID();
		createdAccounts.add(subject);
		User admin = new User(subject, "admin-cannot-report@example.test", "Test Admin");
		admin.setRole(UserRole.ADMIN);
		users.save(admin);
		String token = sign(subject, "admin-cannot-report@example.test", Instant.now().plus(5, ChronoUnit.MINUTES));

		String body = """
				{"description":"A description long enough to satisfy the ten character minimum.",
				 "issueType":"POTHOLE","latitude":12.9756,"longitude":77.6068}
				""";
		ResponseEntity<String> response = postReport(token, body);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
	}

	@Test
	void aValidAdminTokenIsRejectedWhenAcceptingACleanupWith403() throws Exception {
		// A real complaint, filed by an ordinary citizen over the same public
		// API a phone would use — not a shortcut through the service layer.
		UUID reporterSubject = UUID.randomUUID();
		createdAccounts.add(reporterSubject);
		String reporterToken = sign(reporterSubject, "reporter-for-admin-test@example.test",
				Instant.now().plus(5, ChronoUnit.MINUTES));
		String reportBody = """
				{"description":"A description long enough to satisfy the ten character minimum.",
				 "issueType":"POTHOLE","latitude":12.9756,"longitude":77.6068}
				""";
		ResponseEntity<String> created = postReport(reporterToken, reportBody);
		assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		String trackingId = extractTrackingId(Objects.requireNonNull(created.getBody()));
		createdComplaintTrackingIds.add(trackingId);

		UUID adminSubject = UUID.randomUUID();
		createdAccounts.add(adminSubject);
		User admin = new User(adminSubject, "admin-cannot-accept@example.test", "Test Admin");
		admin.setRole(UserRole.ADMIN);
		users.save(admin);
		String adminToken = sign(adminSubject, "admin-cannot-accept@example.test",
				Instant.now().plus(5, ChronoUnit.MINUTES));

		ResponseEntity<String> response = post(
				"/api/complaints/" + trackingId + "/cleanup/accept", adminToken, "{}");

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
	}

	@Test
	void adminIsExcludedFromTheLeaderboard() throws Exception {
		UUID subject = UUID.randomUUID();
		createdAccounts.add(subject);
		User admin = new User(subject, "admin-on-leaderboard-test@example.test", "Excluded Admin");
		admin.setRole(UserRole.ADMIN);
		admin = users.save(admin);

		// A direct ledger insert, not a real cleanup — this test is about the
		// ranking query excluding the ADMIN role, not about how the row got
		// there. related_complaint_id is nullable (see V3__points_ledger.sql),
		// so no complaint fixture is needed for the overall board.
		PointsLedger award = PointsLedger.award(admin.getId(), PointsAction.REPORT_SUBMITTED, null);
		award = ledger.save(award);
		createdLedgerIds.add(award.getId());

		ResponseEntity<String> response = get("/api/leaderboard", null);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(response.getBody()).doesNotContain("Excluded Admin");
	}

	// ---------------------------------------------------------------
	// Helpers
	// ---------------------------------------------------------------

	private ResponseEntity<String> get(String path, String token) {
		return rest.exchange(url(path), HttpMethod.GET, new HttpEntity<>(headers(token)), String.class);
	}

	private ResponseEntity<String> post(String path, String token, String jsonBody) {
		HttpHeaders headers = headers(token);
		if (jsonBody != null) {
			headers.setContentType(MediaType.APPLICATION_JSON);
		}
		return rest.exchange(url(path), HttpMethod.POST, new HttpEntity<>(jsonBody, headers), String.class);
	}

	/**
	 * Submit a report the way a phone does now: a multipart request with the
	 * JSON fields in a {@code report} part and a photo in a {@code file} part.
	 */
	private ResponseEntity<String> postReport(String token, String reportJson) {
		HttpHeaders headers = headers(token);
		headers.setContentType(MediaType.MULTIPART_FORM_DATA);

		HttpHeaders jsonPart = new HttpHeaders();
		jsonPart.setContentType(MediaType.APPLICATION_JSON);

		ByteArrayResource photo = new ByteArrayResource(new byte[] { 1, 2, 3 }) {
			@Override
			public String getFilename() {
				return "report.jpg";
			}
		};

		MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
		body.add("report", new HttpEntity<>(reportJson, jsonPart));
		body.add("file", photo);

		return rest.exchange(url("/api/complaints"), HttpMethod.POST,
				new HttpEntity<>(body, headers), String.class);
	}

	private String url(String path) {
		return "http://localhost:" + port + path;
	}

	private static final Pattern TRACKING_ID_PATTERN = Pattern.compile("\"trackingId\":\"([^\"]+)\"");

	private static String extractTrackingId(String responseBody) {
		Matcher matcher = TRACKING_ID_PATTERN.matcher(responseBody);
		if (!matcher.find()) {
			throw new IllegalStateException("No trackingId found in response: " + responseBody);
		}
		return matcher.group(1);
	}

	// @NonNull because this always constructs and returns a fresh HttpHeaders —
	// never null — which is what lets callers hand it straight to HttpEntity's
	// constructor without an intermediate null check.
	@NonNull
	private static HttpHeaders headers(String token) {
		HttpHeaders headers = new HttpHeaders();
		if (token != null) {
			headers.setBearerAuth(token);
		}
		return headers;
	}

	private static String sign(UUID subject, String email, Instant expiry) throws Exception {
		JWTClaimsSet claims = new JWTClaimsSet.Builder()
				.subject(subject.toString())
				.issuer(issuer)
				.claim("email", email)
				.issueTime(Date.from(Instant.now()))
				.expirationTime(Date.from(expiry))
				.build();
		SignedJWT jwt = new SignedJWT(
				new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(signingKey.getKeyID()).build(), claims);
		jwt.sign(new RSASSASigner(signingKey));
		return jwt.serialize();
	}
}
