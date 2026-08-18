package com.ugis.backend.cleanup;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.cleanup.dto.AcceptCleanupRequest;
import com.ugis.backend.cleanup.dto.AdminCleanupSummary;
import com.ugis.backend.cleanup.dto.CleanupInfo;
import com.ugis.backend.common.ConflictException;
import com.ugis.backend.common.ForbiddenException;
import com.ugis.backend.common.NotFoundException;
import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintRepository;
import com.ugis.backend.complaint.ComplaintStatus;
import com.ugis.backend.points.PointsService;
import com.ugis.backend.storage.PhotoStorage;
import com.ugis.backend.user.User;
import com.ugis.backend.user.UserRepository;

import lombok.extern.slf4j.Slf4j;

/**
 * The cleanup flow, v1 (roadmap Phase 5): accept locks a complaint to one
 * verified account, proof moves it to admin review, and only admin
 * verification resolves the complaint and pays points. See PointsAction for
 * why participant names never receive them.
 */
@Service
@Slf4j
public class CleanupService {

	private static final List<CleanupStatus> ACTIVE_STATUSES =
			List.of(CleanupStatus.ACCEPTED, CleanupStatus.PROOF_SUBMITTED);

	private final CleanupRepository cleanups;
	private final ComplaintRepository complaints;
	private final UserRepository users;
	private final PhotoStorage photoStorage;
	private final PointsService points;

	public CleanupService(CleanupRepository cleanups, ComplaintRepository complaints,
			UserRepository users, PhotoStorage photoStorage, PointsService points) {
		this.cleanups = cleanups;
		this.complaints = complaints;
		this.users = users;
		this.photoStorage = photoStorage;
		this.points = points;
	}

	/**
	 * Locks an open complaint to the account identified by {@code request.phone}
	 * — found or created exactly like {@code ComplaintService.resolveReporter},
	 * which is this app's existing bar for "a verified account": phone-backed,
	 * not a typed name. Unlike a report, a cleanup cannot be anonymous, because
	 * the whole point of locking is knowing who to credit later.
	 */
	@Transactional
	public CleanupInfo accept(String trackingId, AcceptCleanupRequest request) {
		Complaint complaint = findComplaint(trackingId);

		if (complaint.getStatus() != ComplaintStatus.REPORTED) {
			throw new ConflictException(
					"This report is already " + complaint.getStatus().name().toLowerCase() + " and can't be accepted");
		}

		User owner = users.findByPhone(request.phone())
				.orElseGet(() -> users.save(new User(request.name(), request.phone())));

		Cleanup cleanup = new Cleanup();
		cleanup.setComplaint(complaint);
		cleanup.setOwner(owner);
		cleanup.setStatus(CleanupStatus.ACCEPTED);
		cleanup.setPlannedDate(request.plannedDate());

		try {
			cleanup = cleanups.save(cleanup);
		} catch (DataIntegrityViolationException e) {
			// The partial unique index is the real guard against two owners
			// racing to accept the same complaint; the status check above is
			// just the friendly, common-case message.
			throw new ConflictException("This report was just locked by someone else");
		}

		complaint.setStatus(ComplaintStatus.IN_PROGRESS);
		complaints.save(complaint);

		return CleanupInfo.from(cleanup);
	}

	/**
	 * The owner uploads proof. Re-checked against the phone supplied at accept,
	 * because there is no session or login to establish "this caller is the
	 * owner" any other way — the same phone-as-identifier bar used everywhere
	 * else in this app.
	 */
	@Transactional
	public CleanupInfo submitProof(String trackingId, String phone, MultipartFile file,
			String participantNames, Integer participantCount) {
		Complaint complaint = findComplaint(trackingId);
		Cleanup cleanup = cleanups.findFirstByComplaint_IdAndStatusIn(complaint.getId(), ACTIVE_STATUSES)
				.orElseThrow(() -> new ConflictException("This report has no active cleanup to submit proof for"));

		if (cleanup.getStatus() != CleanupStatus.ACCEPTED) {
			throw new ConflictException("Proof was already submitted for this cleanup");
		}
		if (!cleanup.getOwner().getPhone().equals(phone.trim())) {
			throw new ForbiddenException("This phone number doesn't match the cleanup's owner");
		}

		String url = photoStorage.store(file);
		cleanup.setProofPhotoUrl(url);
		cleanup.setParticipantNames(blankToNull(participantNames));
		cleanup.setParticipantCount(participantCount);
		cleanup.setSubmittedAt(Instant.now());
		cleanup.setStatus(CleanupStatus.PROOF_SUBMITTED);

		return CleanupInfo.from(cleanups.save(cleanup));
	}

	/**
	 * Admin verifies the proof. The only place points enter the ledger for this
	 * whole flow — never on accept, never on proof submission.
	 *
	 * <p>Both awards are attempted inside this one transaction, same pattern as
	 * {@code ComplaintService.create}: the status changes and the points commit
	 * together or not at all. {@code awardIssueResolved} always fires (the
	 * owner is never null); {@code awardOwnReportResolved} is a no-op for an
	 * anonymous report, and fires normally even when the reporter and the owner
	 * are the same person — v1 allows self-resolution, see PointsAction.
	 */
	@Transactional
	public AdminCleanupSummary verify(@NonNull UUID cleanupId) {
		Cleanup cleanup = findCleanup(cleanupId);
		if (cleanup.getStatus() != CleanupStatus.PROOF_SUBMITTED) {
			throw new ConflictException("Only a submitted cleanup can be verified");
		}

		cleanup.setStatus(CleanupStatus.VERIFIED);
		cleanup.setVerifiedAt(Instant.now());
		cleanups.save(cleanup);

		Complaint complaint = cleanup.getComplaint();
		complaint.setStatus(ComplaintStatus.RESOLVED);
		complaints.save(complaint);

		points.awardIssueResolved(cleanup.getOwner().getId(), complaint.getId());
		points.awardOwnReportResolved(
				complaint.getUser() == null ? null : complaint.getUser().getId(),
				complaint.getId());

		log.info("Cleanup {} verified for complaint {}", cleanupId, complaint.getTrackingId());
		return AdminCleanupSummary.from(cleanup);
	}

	/** Admin rejects the proof. The complaint reopens; no points are touched. */
	@Transactional
	public AdminCleanupSummary reject(@NonNull UUID cleanupId) {
		Cleanup cleanup = findCleanup(cleanupId);
		if (cleanup.getStatus() != CleanupStatus.PROOF_SUBMITTED) {
			throw new ConflictException("Only a submitted cleanup can be rejected");
		}

		cleanup.setStatus(CleanupStatus.REJECTED);
		cleanups.save(cleanup);

		Complaint complaint = cleanup.getComplaint();
		complaint.setStatus(ComplaintStatus.REPORTED);
		complaints.save(complaint);

		log.info("Cleanup {} rejected for complaint {}", cleanupId, complaint.getTrackingId());
		return AdminCleanupSummary.from(cleanup);
	}

	/** What a citizen sees on the complaint: the latest attempt, or none. */
	@Transactional(readOnly = true)
	public Optional<CleanupInfo> current(String trackingId) {
		Complaint complaint = findComplaint(trackingId);
		return cleanups.findFirstByComplaint_IdOrderByAcceptedAtDesc(complaint.getId())
				.map(CleanupInfo::from);
	}

	@Transactional(readOnly = true)
	public Page<AdminCleanupSummary> pending(Pageable pageable) {
		return cleanups.findByStatusOrderBySubmittedAtAsc(CleanupStatus.PROOF_SUBMITTED, pageable)
				.map(AdminCleanupSummary::from);
	}

	private Complaint findComplaint(String trackingId) {
		return complaints.findByTrackingId(trackingId.trim().toUpperCase())
				.orElseThrow(() -> new NotFoundException("No report found with tracking ID " + trackingId));
	}

	private Cleanup findCleanup(@NonNull UUID cleanupId) {
		return cleanups.findById(cleanupId)
				.orElseThrow(() -> new NotFoundException("No cleanup found with id " + cleanupId));
	}

	private static String blankToNull(String value) {
		return (value == null || value.isBlank()) ? null : value.trim();
	}
}
