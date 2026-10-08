package com.ugis.backend.cleanup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.cleanup.dto.AcceptCleanupRequest;
import com.ugis.backend.cleanup.dto.AdminCleanupSummary;
import com.ugis.backend.cleanup.dto.CleanupInfo;
import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintRepository;
import com.ugis.backend.complaint.ComplaintService;
import com.ugis.backend.complaint.ComplaintStatus;
import com.ugis.backend.complaint.IssueType;
import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.points.PointsAction;
import com.ugis.backend.points.PointsLedger;
import com.ugis.backend.points.PointsLedgerRepository;
import com.ugis.backend.storage.PhotoStorage;
import com.ugis.backend.support.AbstractIntegrationTest;
import com.ugis.backend.support.TestJwts;
import com.ugis.backend.user.AccountService;

/**
 * Roadmap Phase 5 — the full cleanup loop: accept, submit proof, admin
 * verifies, points land, the complaint resolves. And the two things that must
 * stay true no matter what: nothing is awarded before verification, and
 * nothing is ever awarded to a typed name.
 *
 * <p>Runs against the real database. Every test inherits
 * {@link AbstractIntegrationTest}'s transaction, rolled back the moment it
 * returns. {@link PhotoStorage} is mocked so the test exercises status
 * transitions and the ledger, not the local-disk photo pipeline (which has no
 * coverage yet — a separate, already known gap, see docs/PROCESS.md).
 *
 * <p>Phase 7 made every actor here authenticated — {@code report}, {@code
 * accept} and {@code submitProof} each take the caller's {@link Jwt} instead
 * of a typed phone number, built with {@link TestJwts} the same way
 * {@code SupabaseJwtVerificationTest} proves the real decoder accepts one.
 */
class CleanupFlowIntegrationTest extends AbstractIntegrationTest {

	private static final double MG_ROAD_LAT = 12.9756;
	private static final double MG_ROAD_LNG = 77.6068;

	@Autowired
	private ComplaintService complaintService;

	@Autowired
	private ComplaintRepository complaints;

	@Autowired
	private CleanupService cleanupService;

	@Autowired
	private CleanupRepository cleanups;

	@Autowired
	private PointsLedgerRepository ledger;

	@Autowired
	private AccountService accounts;

	// PhotoStorage is mocked and stubbed by AbstractIntegrationTest; this suite
	// re-stubs store() per test for the proof-photo URL it asserts on.

	private static CreateComplaintRequest reportRequest() {
		return new CreateComplaintRequest(
				"A description long enough to satisfy the ten character minimum.",
				IssueType.GARBAGE,
				MG_ROAD_LAT,
				MG_ROAD_LNG,
				"Test address",
				null);
	}

	private static MultipartFile fakeProofPhoto() {
		return new MockMultipartFile("file", "proof.jpg", "image/jpeg", new byte[] { 1, 2, 3 });
	}

	private static Jwt owner(String name) {
		return TestJwts.of(UUID.randomUUID(), name.toLowerCase().replace(' ', '.') + "@example.test", name);
	}

	private static Jwt user(String name, String username) {
		return TestJwts.of(
				UUID.randomUUID(),
				username.replace('_', '.') + "@example.test",
				name,
				username);
	}

	private List<PointsLedger> ledgerRowsFor(UUID complaintId) {
		return ledger.findAll().stream()
				.filter(row -> complaintId.equals(row.getRelatedComplaintId()))
				.toList();
	}

	/**
	 * Only the two cleanup-resolution awards — excludes REPORT_SUBMITTED, which
	 * already posts at creation time and is irrelevant to what these tests check.
	 */
	private List<PointsLedger> resolutionAwardsFor(UUID complaintId) {
		return ledgerRowsFor(complaintId).stream()
				.filter(row -> row.getActionType() == PointsAction.ISSUE_RESOLVED
						|| row.getActionType() == PointsAction.OWN_REPORT_RESOLVED)
				.toList();
	}

	@Test
	void fullLoop_acceptProofVerify_awardsOwnerAndReporterOnlyAtVerification() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		ComplaintResponse report = complaintService.create(reportRequest(), testPhoto(),TestJwts.newUser());
		// requireNonNull: the entity was just loaded from the database by this
		// exact tracking id, so its generated id genuinely cannot be null here —
		// only Lombok's plain getter can't say so statically.
		UUID complaintId = Objects.requireNonNull(
				complaints.findByTrackingId(report.trackingId()).orElseThrow().getId());

		Jwt ownerJwt = owner("Test Owner");

		// Accept: locks the complaint, moves it to IN_PROGRESS. No points yet.
		CleanupInfo accepted = cleanupService.accept(
				report.trackingId(), new AcceptCleanupRequest(null), ownerJwt);
		assertThat(accepted.status()).isEqualTo(CleanupStatus.ACCEPTED);
		assertThat(complaints.findById(complaintId).orElseThrow().getStatus())
				.isEqualTo(ComplaintStatus.IN_PROGRESS);
		assertThat(resolutionAwardsFor(complaintId)).isEmpty();

		// Proof: owner re-identifies via the same JWT. Still no points.
		CleanupInfo submitted = cleanupService.submitProof(report.trackingId(), ownerJwt,
				fakeProofPhoto(), "Alice, Bob");
		assertThat(submitted.status()).isEqualTo(CleanupStatus.PROOF_SUBMITTED);
		assertThat(submitted.participantNames()).isEqualTo("Alice, Bob");
		// N names = N participants, always — see CleanupService#submitProof.
		assertThat(submitted.participantCount()).isEqualTo(2);
		assertThat(resolutionAwardsFor(complaintId)).isEmpty();

		Cleanup cleanup = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();

		// Verify: the only step that resolves the complaint and touches the ledger.
		AdminCleanupSummary verified = cleanupService.verify(
				Objects.requireNonNull(cleanup.getId()), TestJwts.newUser());
		assertThat(verified.proofPhotoUrl()).isEqualTo("/uploads/test/proof.jpg");

		Complaint resolved = complaints.findById(complaintId).orElseThrow();
		assertThat(resolved.getStatus()).isEqualTo(ComplaintStatus.RESOLVED);

		List<PointsLedger> awards = resolutionAwardsFor(complaintId);
		assertThat(awards).hasSize(2);

		PointsLedger ownerAward = awards.stream()
				.filter(a -> a.getActionType() == PointsAction.ISSUE_RESOLVED)
				.findFirst().orElseThrow();
		assertThat(ownerAward.getUserId()).isEqualTo(cleanup.getOwner().getId());
		assertThat(ownerAward.getPoints()).isEqualTo(PointsAction.ISSUE_RESOLVED.points());

		PointsLedger reporterAward = awards.stream()
				.filter(a -> a.getActionType() == PointsAction.OWN_REPORT_RESOLVED)
				.findFirst().orElseThrow();
		assertThat(reporterAward.getUserId()).isEqualTo(resolved.getUser().getId());
		assertThat(reporterAward.getPoints()).isEqualTo(PointsAction.OWN_REPORT_RESOLVED.points());

		// Never to a name — nothing in the ledger references "Alice" or "Bob" in
		// any form; the only two userIds that appear are real accounts.
		assertThat(awards).extracting(a -> a.getUserId())
				.containsExactlyInAnyOrder(cleanup.getOwner().getId(), resolved.getUser().getId());
	}

	@Test
	void rejection_reopensTheComplaintAndAwardsNothing() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		ComplaintResponse report = complaintService.create(reportRequest(), testPhoto(),TestJwts.newUser());
		UUID complaintId = Objects.requireNonNull(
				complaints.findByTrackingId(report.trackingId()).orElseThrow().getId());

		Jwt ownerJwt = owner("Test Owner");
		cleanupService.accept(report.trackingId(), new AcceptCleanupRequest(null), ownerJwt);
		cleanupService.submitProof(report.trackingId(), ownerJwt, fakeProofPhoto(), null);
		Cleanup cleanup = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();
		UUID cleanupId = Objects.requireNonNull(cleanup.getId());

		cleanupService.reject(cleanupId);

		assertThat(complaints.findById(complaintId).orElseThrow().getStatus())
				.isEqualTo(ComplaintStatus.REPORTED);
		assertThat(cleanups.findById(cleanupId).orElseThrow().getStatus())
				.isEqualTo(CleanupStatus.REJECTED);
		assertThat(resolutionAwardsFor(complaintId)).isEmpty();
	}

	@Test
	void aRejectedComplaintCanBeAcceptedAgain() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		ComplaintResponse report = complaintService.create(reportRequest(), testPhoto(),TestJwts.newUser());
		String trackingId = report.trackingId();

		Jwt firstOwner = owner("First Owner");
		cleanupService.accept(trackingId, new AcceptCleanupRequest(null), firstOwner);
		cleanupService.submitProof(trackingId, firstOwner, fakeProofPhoto(), null);
		UUID complaintId = Objects.requireNonNull(
				complaints.findByTrackingId(trackingId).orElseThrow().getId());
		Cleanup first = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();
		cleanupService.reject(Objects.requireNonNull(first.getId()));

		// A second owner can now lock the same, reopened complaint.
		CleanupInfo second = cleanupService.accept(
				trackingId, new AcceptCleanupRequest(null), owner("Second Owner"));
		assertThat(second.ownerName()).isEqualTo("Second Owner");
		assertThat(cleanups.findAll().stream().filter(c -> c.getComplaint().getId().equals(complaintId)).count())
				.isEqualTo(2);
	}

	@Test
	void aSecondOwnerCannotAcceptAnAlreadyLockedComplaint() {
		ComplaintResponse report = complaintService.create(reportRequest(), testPhoto(),TestJwts.newUser());

		cleanupService.accept(report.trackingId(), new AcceptCleanupRequest(null), owner("First Owner"));

		org.assertj.core.api.Assertions.assertThatThrownBy(() ->
				cleanupService.accept(report.trackingId(), new AcceptCleanupRequest(null), owner("Second Owner")))
				.isInstanceOf(com.ugis.backend.common.ConflictException.class);
	}

	@Test
	void selfResolution_isAllowedInV1_andPaysBothAwardsToTheSamePerson() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		Jwt reporter = owner("Test Reporter");
		ComplaintResponse report = complaintService.create(reportRequest(), testPhoto(),reporter);
		UUID complaintId = Objects.requireNonNull(
				complaints.findByTrackingId(report.trackingId()).orElseThrow().getId());

		// The reporter locks and cleans their own report — same JWT both times.
		cleanupService.accept(report.trackingId(), new AcceptCleanupRequest(null), reporter);
		cleanupService.submitProof(report.trackingId(), reporter, fakeProofPhoto(), null);
		Cleanup cleanup = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();

		cleanupService.verify(Objects.requireNonNull(cleanup.getId()), TestJwts.newUser());

		List<PointsLedger> awards = resolutionAwardsFor(complaintId);
		assertThat(awards).hasSize(2);
		assertThat(awards).allMatch(a -> a.getUserId().equals(cleanup.getOwner().getId()));
		assertThat(awards).extracting(a -> a.getPoints())
				.containsExactlyInAnyOrder(
						PointsAction.ISSUE_RESOLVED.points(),
						PointsAction.OWN_REPORT_RESOLVED.points());
	}

	@Test
	void approvedCleanupParticipantsReceiveIssueResolvedPointsAfterOwnerApproval() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		ComplaintResponse report = complaintService.create(reportRequest(), testPhoto(),TestJwts.newUser());
		UUID complaintId = Objects.requireNonNull(
				complaints.findByTrackingId(report.trackingId()).orElseThrow().getId());

		Jwt ownerJwt = user("Cleanup Owner", "cleanup_owner");
		Jwt helperJwt = user("Cleanup Helper", "cleanup_helper");
		accounts.findOrCreate(helperJwt);

		cleanupService.accept(report.trackingId(), new AcceptCleanupRequest(null), ownerJwt);
		CleanupInfo requested = cleanupService.apply(report.trackingId(), helperJwt);
		UUID helperParticipantId = requested.participants().stream()
				.filter(p -> "Cleanup Helper".equals(p.name()))
				.findFirst()
				.orElseThrow()
				.id();

		CleanupInfo approved = cleanupService.approveParticipant(
				report.trackingId(), helperParticipantId, ownerJwt);
		assertThat(approved.participants()).anySatisfy(p -> {
			assertThat(p.name()).isEqualTo("Cleanup Helper");
			assertThat(p.status()).isEqualTo(CleanupParticipantStatus.APPROVED);
		});

		cleanupService.submitProof(report.trackingId(), ownerJwt, fakeProofPhoto(), null);
		Cleanup cleanup = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();
		cleanupService.verify(Objects.requireNonNull(cleanup.getId()), TestJwts.newUser());

		List<PointsLedger> issueResolved = resolutionAwardsFor(complaintId).stream()
				.filter(a -> a.getActionType() == PointsAction.ISSUE_RESOLVED)
				.toList();

		UUID ownerId = Objects.requireNonNull(cleanup.getOwner().getId());
		UUID helperId = Objects.requireNonNull(accounts.findOrCreate(helperJwt).getId());
		List<UUID> awardedUserIds = issueResolved.stream()
				.map(a -> Objects.requireNonNull(a.getUserId()))
				.toList();

		assertThat(issueResolved).hasSize(2);
		assertThat(awardedUserIds).containsExactlyInAnyOrder(ownerId, helperId);
	}
}
