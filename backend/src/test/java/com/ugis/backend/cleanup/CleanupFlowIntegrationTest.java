package com.ugis.backend.cleanup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;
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

/**
 * Roadmap Phase 5 — the full cleanup loop: accept, submit proof, admin
 * verifies, points land, the complaint resolves. And the two things that must
 * stay true no matter what: nothing is awarded before verification, and
 * nothing is ever awarded to a typed name.
 *
 * <p>Runs against the real database, {@code @Transactional} and rolled back —
 * same discipline as {@code PointsAwardIntegrationTest}. {@link PhotoStorage}
 * is mocked so the test exercises status transitions and the ledger, not the
 * local-disk photo pipeline (which has no coverage yet — a separate, already
 * known gap, see docs/PROCESS.md).
 */
@SpringBootTest
class CleanupFlowIntegrationTest {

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

	@MockitoBean
	private PhotoStorage photoStorage;

	private static CreateComplaintRequest reportRequest(String reporterPhone) {
		return new CreateComplaintRequest(
				"A description long enough to satisfy the ten character minimum.",
				IssueType.GARBAGE,
				MG_ROAD_LAT,
				MG_ROAD_LNG,
				"Test address",
				reporterPhone == null ? null : "Test Reporter",
				reporterPhone);
	}

	private static MultipartFile fakeProofPhoto() {
		return new MockMultipartFile("file", "proof.jpg", "image/jpeg", new byte[] { 1, 2, 3 });
	}

	private List<PointsLedger> ledgerRowsFor(UUID complaintId) {
		return ledger.findAll().stream()
				.filter(row -> complaintId.equals(row.getRelatedComplaintId()))
				.toList();
	}

	/**
	 * Only the two cleanup-resolution awards — excludes REPORT_SUBMITTED, which
	 * already posts at creation time whenever the reporter has a phone number
	 * and is irrelevant to what these tests check.
	 */
	private List<PointsLedger> resolutionAwardsFor(UUID complaintId) {
		return ledgerRowsFor(complaintId).stream()
				.filter(row -> row.getActionType() == PointsAction.ISSUE_RESOLVED
						|| row.getActionType() == PointsAction.OWN_REPORT_RESOLVED)
				.toList();
	}

	@Test
	@Transactional
	void fullLoop_acceptProofVerify_awardsOwnerAndReporterOnlyAtVerification() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		ComplaintResponse report = complaintService.create(reportRequest("+919000000101"));
		UUID complaintId = complaints.findByTrackingId(report.trackingId()).orElseThrow().getId();

		// Accept: locks the complaint, moves it to IN_PROGRESS. No points yet.
		CleanupInfo accepted = cleanupService.accept(report.trackingId(),
				new AcceptCleanupRequest("Test Owner", "+919000000102", null));
		assertThat(accepted.status()).isEqualTo(CleanupStatus.ACCEPTED);
		assertThat(complaints.findById(complaintId).orElseThrow().getStatus())
				.isEqualTo(ComplaintStatus.IN_PROGRESS);
		assertThat(resolutionAwardsFor(complaintId)).isEmpty();

		// Proof: owner re-identifies by the same phone. Still no points.
		CleanupInfo submitted = cleanupService.submitProof(report.trackingId(), "+919000000102",
				fakeProofPhoto(), "Alice, Bob", 3);
		assertThat(submitted.status()).isEqualTo(CleanupStatus.PROOF_SUBMITTED);
		assertThat(submitted.participantNames()).isEqualTo("Alice, Bob");
		assertThat(submitted.participantCount()).isEqualTo(3);
		assertThat(resolutionAwardsFor(complaintId)).isEmpty();

		Cleanup cleanup = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();

		// Verify: the only step that resolves the complaint and touches the ledger.
		AdminCleanupSummary verified = cleanupService.verify(cleanup.getId());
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
		assertThat(awards).extracting(PointsLedger::getUserId)
				.containsExactlyInAnyOrder(cleanup.getOwner().getId(), resolved.getUser().getId());
	}

	@Test
	@Transactional
	void rejection_reopensTheComplaintAndAwardsNothing() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		ComplaintResponse report = complaintService.create(reportRequest("+919000000103"));
		UUID complaintId = complaints.findByTrackingId(report.trackingId()).orElseThrow().getId();

		cleanupService.accept(report.trackingId(),
				new AcceptCleanupRequest("Test Owner", "+919000000104", null));
		cleanupService.submitProof(report.trackingId(), "+919000000104", fakeProofPhoto(), null, null);
		Cleanup cleanup = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();

		cleanupService.reject(cleanup.getId());

		assertThat(complaints.findById(complaintId).orElseThrow().getStatus())
				.isEqualTo(ComplaintStatus.REPORTED);
		assertThat(cleanups.findById(cleanup.getId()).orElseThrow().getStatus())
				.isEqualTo(CleanupStatus.REJECTED);
		assertThat(resolutionAwardsFor(complaintId)).isEmpty();
	}

	@Test
	@Transactional
	void aRejectedComplaintCanBeAcceptedAgain() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		ComplaintResponse report = complaintService.create(reportRequest(null));
		String trackingId = report.trackingId();

		cleanupService.accept(trackingId, new AcceptCleanupRequest("First Owner", "+919000000105", null));
		cleanupService.submitProof(trackingId, "+919000000105", fakeProofPhoto(), null, null);
		UUID complaintId = complaints.findByTrackingId(trackingId).orElseThrow().getId();
		Cleanup first = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();
		cleanupService.reject(first.getId());

		// A second owner can now lock the same, reopened complaint.
		CleanupInfo second = cleanupService.accept(trackingId,
				new AcceptCleanupRequest("Second Owner", "+919000000106", null));
		assertThat(second.ownerName()).isEqualTo("Second Owner");
		assertThat(cleanups.findAll().stream().filter(c -> c.getComplaint().getId().equals(complaintId)).count())
				.isEqualTo(2);
	}

	@Test
	@Transactional
	void aSecondOwnerCannotAcceptAnAlreadyLockedComplaint() {
		ComplaintResponse report = complaintService.create(reportRequest(null));

		cleanupService.accept(report.trackingId(),
				new AcceptCleanupRequest("First Owner", "+919000000107", null));

		org.assertj.core.api.Assertions.assertThatThrownBy(() ->
				cleanupService.accept(report.trackingId(),
						new AcceptCleanupRequest("Second Owner", "+919000000108", null)))
				.isInstanceOf(com.ugis.backend.common.ConflictException.class);
	}

	@Test
	@Transactional
	void selfResolution_isAllowedInV1_andPaysBothAwardsToTheSamePerson() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/proof.jpg");

		String phone = "+919000000109";
		ComplaintResponse report = complaintService.create(reportRequest(phone));
		UUID complaintId = complaints.findByTrackingId(report.trackingId()).orElseThrow().getId();

		// The reporter locks and cleans their own report.
		cleanupService.accept(report.trackingId(), new AcceptCleanupRequest("Test Reporter", phone, null));
		cleanupService.submitProof(report.trackingId(), phone, fakeProofPhoto(), null, null);
		Cleanup cleanup = cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaintId).orElseThrow();

		cleanupService.verify(cleanup.getId());

		List<PointsLedger> awards = resolutionAwardsFor(complaintId);
		assertThat(awards).hasSize(2);
		assertThat(awards).allMatch(a -> a.getUserId().equals(cleanup.getOwner().getId()));
		assertThat(awards).extracting(PointsLedger::getPoints)
				.containsExactlyInAnyOrder(
						PointsAction.ISSUE_RESOLVED.points(),
						PointsAction.OWN_REPORT_RESOLVED.points());
	}
}
