package com.ugis.backend.cleanup;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.lang.NonNull;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.cleanup.dto.AcceptCleanupRequest;
import com.ugis.backend.cleanup.dto.AddCleanupParticipantRequest;
import com.ugis.backend.cleanup.dto.AdminCleanupSummary;
import com.ugis.backend.cleanup.dto.CleanupInfo;
import com.ugis.backend.cleanup.dto.CleanupParticipantSummary;
import com.ugis.backend.cleanup.dto.MyCleanupSummary;
import com.ugis.backend.common.ConflictException;
import com.ugis.backend.common.ForbiddenException;
import com.ugis.backend.common.NotFoundException;
import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintRepository;
import com.ugis.backend.complaint.ComplaintStatus;
import com.ugis.backend.points.PointsService;
import com.ugis.backend.storage.PhotoStorage;
import com.ugis.backend.user.AccountService;
import com.ugis.backend.user.User;
import com.ugis.backend.user.UserRepository;
import com.ugis.backend.user.UserRole;
import com.ugis.backend.user.UsernamePolicy;
import com.ugis.backend.ward.Ward;
import com.ugis.backend.ward.WardRepository;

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
	private final CleanupParticipantRepository participants;
	private final ComplaintRepository complaints;
	private final AccountService accounts;
	private final UserRepository users;
	private final UsernamePolicy usernamePolicy;
	private final WardRepository wards;
	private final PhotoStorage photoStorage;
	private final PointsService points;

	public CleanupService(CleanupRepository cleanups, CleanupParticipantRepository participants,
			ComplaintRepository complaints, AccountService accounts, UserRepository users,
			UsernamePolicy usernamePolicy, WardRepository wards, PhotoStorage photoStorage, PointsService points) {
		this.cleanups = cleanups;
		this.participants = participants;
		this.complaints = complaints;
		this.accounts = accounts;
		this.users = users;
		this.usernamePolicy = usernamePolicy;
		this.wards = wards;
		this.photoStorage = photoStorage;
		this.points = points;
	}

	/**
	 * Locks an open complaint to the caller's account (Phase 7 — authenticated
	 * only). Unlike a report, a cleanup cannot be anonymous, because the whole
	 * point of locking is knowing who to credit later.
	 */
	@Transactional
	public CleanupInfo accept(String trackingId, AcceptCleanupRequest request, Jwt jwt) {
		Complaint complaint = findComplaint(trackingId);

		if (complaint.getStatus() != ComplaintStatus.REPORTED) {
			throw new ConflictException(
					"This report is already " + complaint.getStatus().name().toLowerCase() + " and can't be accepted");
		}

		User owner = accounts.findOrCreate(jwt);
		requireNotAdmin(owner, "Admin accounts verify cleanups and cannot accept them");

		Cleanup cleanup = new Cleanup();
		cleanup.setComplaint(complaint);
		cleanup.setOwner(owner);
		cleanup.setStatus(CleanupStatus.ACCEPTED);
		cleanup.setPlannedAt(request.plannedAt());

		try {
			cleanup = cleanups.save(cleanup);
			CleanupParticipant ownerParticipant = approvedParticipant(cleanup, owner, owner, cleanup.getAcceptedAt());
			participants.save(ownerParticipant);
		} catch (DataIntegrityViolationException e) {
			// The partial unique index is the real guard against two owners
			// racing to accept the same complaint; the status check above is
			// just the friendly, common-case message.
			throw new ConflictException("This report was just locked by someone else");
		}

		complaint.setStatus(ComplaintStatus.IN_PROGRESS);
		complaints.save(complaint);

		return info(cleanup);
	}

	/**
	 * The owner uploads proof. Re-checked against the authenticated caller
	 * (Phase 7) — previously this compared a caller-supplied phone number,
	 * which was only ever as trustworthy as whatever the client sent; now it's
	 * the same verified account identity the whole request already carries.
	 */
	@Transactional
	public CleanupInfo submitProof(String trackingId, Jwt jwt, MultipartFile file, String participantNames) {
		Complaint complaint = findComplaint(trackingId);
		Cleanup cleanup = cleanups
				.findFirstByComplaint_IdAndStatusIn(Objects.requireNonNull(complaint.getId()), ACTIVE_STATUSES)
				.orElseThrow(() -> new ConflictException("This report has no active cleanup to submit proof for"));

		if (cleanup.getStatus() != CleanupStatus.ACCEPTED) {
			throw new ConflictException("Proof was already submitted for this cleanup");
		}
		User caller = accounts.findOrCreate(jwt);
		if (!cleanup.getOwner().getId().equals(caller.getId())) {
			throw new ForbiddenException("Only the cleanup's owner can submit proof");
		}

		String url = photoStorage.store(file);
		String names = blankToNull(participantNames);
		cleanup.setProofPhotoUrl(url);
		cleanup.setParticipantNames(names);
		// Derived from the names list, never taken separately from the client —
		// the two could never disagree if there is only ever one source of truth.
		// See the "1 participant" display bug this closes.
		cleanup.setParticipantCount(participantCount(names));
		cleanup.setSubmittedAt(Instant.now());
		cleanup.setStatus(CleanupStatus.PROOF_SUBMITTED);

		return info(cleanups.save(cleanup));
	}

	/** N comma-separated names = N participants, always — see {@link #submitProof}. */
	private static Integer participantCount(String participantNames) {
		if (participantNames == null) {
			return null;
		}
		return (int) java.util.Arrays.stream(participantNames.split(","))
				.map(name -> name.trim())
				.filter(name -> !name.isEmpty())
				.count();
	}

	/**
	 * Admin verifies the proof. The only place points enter the ledger for this
	 * whole flow — never on accept, never on proof submission.
	 *
	 * <p>Both awards are attempted inside this one transaction, same pattern as
	 * {@code ComplaintService.create}: the status changes and the points commit
	 * together or not at all. {@code awardIssueResolved} always fires (the
	 * owner is never null); {@code awardOwnReportResolved} is a no-op only for
	 * the handful of pre-Phase-7 anonymous reports still in the table (every
	 * report filed from here on has a reporter), and fires normally even when
	 * the reporter and the owner are the same person — v1 allows
	 * self-resolution, see PointsAction.
	 *
	 * @param jwt the verifying admin — recorded on {@code cleanups.verified_by},
	 *            dormant until now for lack of an admin account to reference
	 */
	@Transactional
	public AdminCleanupSummary verify(@NonNull UUID cleanupId, Jwt jwt) {
		Cleanup cleanup = findCleanup(cleanupId);
		if (cleanup.getStatus() != CleanupStatus.PROOF_SUBMITTED) {
			throw new ConflictException("Only a submitted cleanup can be verified");
		}

		cleanup.setStatus(CleanupStatus.VERIFIED);
		cleanup.setVerifiedAt(Instant.now());
		cleanup.setVerifiedBy(Objects.requireNonNull(accounts.findOrCreate(jwt).getId()));
		cleanups.save(cleanup);

		Complaint complaint = cleanup.getComplaint();
		complaint.setStatus(ComplaintStatus.RESOLVED);
		complaints.save(complaint);

		List<CleanupParticipant> approved = participants.findAllByCleanup_IdAndStatusIn(
				Objects.requireNonNull(cleanup.getId()), List.of(CleanupParticipantStatus.APPROVED));
		if (approved.isEmpty()) {
			points.awardIssueResolved(
					Objects.requireNonNull(cleanup.getOwner().getId()), Objects.requireNonNull(complaint.getId()));
		} else {
			for (CleanupParticipant participant : approved) {
				points.awardIssueResolved(
						Objects.requireNonNull(participant.getUser().getId()), Objects.requireNonNull(complaint.getId()));
			}
		}
		points.awardOwnReportResolved(
				complaint.getUser() == null ? null : complaint.getUser().getId(),
				Objects.requireNonNull(complaint.getId()));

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
				.map(this::info);
	}

	@Transactional
	public CleanupInfo invite(String trackingId, AddCleanupParticipantRequest request, Jwt jwt) {
		Cleanup cleanup = activeCleanupForOwner(trackingId, jwt);
		UsernamePolicy.UsernameCandidate username = usernamePolicy.requireUsable(request.username());
		User invited = users.findByUsernameNormalized(username.normalized())
				.orElseThrow(() -> new NotFoundException("No user found with username @" + username.username()));
		requireNotAdmin(invited, "Admin accounts cannot participate in cleanups");
		User owner = cleanup.getOwner();

		CleanupParticipant participant = participants
				.findByCleanup_IdAndUser_Id(Objects.requireNonNull(cleanup.getId()), Objects.requireNonNull(invited.getId()))
				.orElseGet(() -> {
					CleanupParticipant created = new CleanupParticipant();
					created.setCleanup(cleanup);
					created.setUser(invited);
					return created;
				});
		if (participant.getStatus() == CleanupParticipantStatus.APPROVED) {
			throw new ConflictException("This user is already approved for the cleanup");
		}
		participant.setStatus(CleanupParticipantStatus.INVITED);
		participant.setInvitedBy(owner.getId());
		participant.setRequestedAt(null);
		participant.setApprovedAt(null);
		participants.save(participant);
		return info(cleanup);
	}

	@Transactional
	public CleanupInfo apply(String trackingId, Jwt jwt) {
		Cleanup cleanup = activeCleanup(trackingId);
		User caller = accounts.findOrCreate(jwt);
		requireNotAdmin(caller, "Admin accounts cannot participate in cleanups");
		UUID cleanupId = Objects.requireNonNull(cleanup.getId());
		UUID callerId = Objects.requireNonNull(caller.getId());
		if (cleanup.getOwner().getId().equals(callerId)) {
			return info(cleanup);
		}

		CleanupParticipant participant = participants.findByCleanup_IdAndUser_Id(cleanupId, callerId)
				.orElseGet(() -> {
					CleanupParticipant created = new CleanupParticipant();
					created.setCleanup(cleanup);
					created.setUser(caller);
					return created;
				});
		if (participant.getStatus() == CleanupParticipantStatus.APPROVED) {
			return info(cleanup);
		}
		participant.setStatus(CleanupParticipantStatus.REQUESTED);
		participant.setRequestedAt(Instant.now());
		participant.setApprovedAt(null);
		participants.save(participant);
		return info(cleanup);
	}

	@Transactional
	public CleanupInfo acceptInvite(String trackingId, Jwt jwt) {
		Cleanup cleanup = activeCleanup(trackingId);
		User caller = accounts.findOrCreate(jwt);
		CleanupParticipant participant = participants
				.findByCleanup_IdAndUser_Id(Objects.requireNonNull(cleanup.getId()), Objects.requireNonNull(caller.getId()))
				.orElseThrow(() -> new NotFoundException("No cleanup invitation found for your account"));
		if (participant.getStatus() != CleanupParticipantStatus.INVITED) {
			throw new ConflictException("Only invited users can accept an invitation");
		}
		participant.setStatus(CleanupParticipantStatus.APPROVED);
		participant.setApprovedAt(Instant.now());
		participants.save(participant);
		return info(cleanup);
	}

	@Transactional
	public CleanupInfo approveParticipant(String trackingId, UUID participantId, Jwt jwt) {
		Cleanup cleanup = activeCleanupForOwner(trackingId, jwt);
		CleanupParticipant participant = participantForCleanup(cleanup, Objects.requireNonNull(participantId));
		if (participant.getStatus() == CleanupParticipantStatus.APPROVED) {
			return info(cleanup);
		}
		participant.setStatus(CleanupParticipantStatus.APPROVED);
		participant.setApprovedAt(Instant.now());
		participants.save(participant);
		return info(cleanup);
	}

	@Transactional
	public CleanupInfo rejectParticipant(String trackingId, UUID participantId, Jwt jwt) {
		Cleanup cleanup = activeCleanupForOwner(trackingId, jwt);
		CleanupParticipant participant = participantForCleanup(cleanup, Objects.requireNonNull(participantId));
		if (cleanup.getOwner().getId().equals(participant.getUser().getId())) {
			throw new ConflictException("The cleanup owner cannot be removed from participants");
		}
		participant.setStatus(CleanupParticipantStatus.REJECTED);
		participant.setApprovedAt(null);
		participants.save(participant);
		return info(cleanup);
	}

	@Transactional(readOnly = true)
	public Page<AdminCleanupSummary> pending(Pageable pageable) {
		return cleanups.findByStatusOrderBySubmittedAtAsc(CleanupStatus.PROOF_SUBMITTED, pageable)
				.map(c -> AdminCleanupSummary.from(c));
	}

	/**
	 * 7.5 — cleanups the caller owns, for the profile's "my activity" view.
	 * Self-scoped by construction — the account is resolved from the caller's
	 * own verified JWT, never a value a client could pass to look up someone
	 * else's cleanups.
	 */
	@Transactional(readOnly = true)
	public Page<MyCleanupSummary> mine(Jwt jwt, Pageable pageable) {
		User caller = accounts.findOrCreate(jwt);
		Page<Cleanup> page = cleanups.findAllByOwner_IdOrderByAcceptedAtDesc(caller.getId(), pageable);
		List<UUID> wardIds = new ArrayList<>();
		for (Cleanup c : page.getContent()) {
			UUID wardId = c.getComplaint().getWardId();
			if (wardId != null && !wardIds.contains(wardId)) {
				wardIds.add(wardId);
			}
		}

		Map<UUID, String> labels = new LinkedHashMap<>();
		for (Ward w : wards.findAllById(wardIds)) {
			labels.put(w.getId(), "Ward %s — %s, %s".formatted(w.getWardId(), w.getWardName(), w.getZoneName()));
		}

		return page.map(c -> MyCleanupSummary.from(c, labels.get(c.getComplaint().getWardId())));
	}

	@Transactional(readOnly = true)
	public Page<MyCleanupSummary> participationMine(Jwt jwt, Pageable pageable) {
		User caller = accounts.findOrCreate(jwt);
		Page<CleanupParticipant> mine = participants.findAllByUser_IdOrderByCreatedAtDesc(caller.getId(), pageable);
		List<UUID> wardIds = new ArrayList<>();
		for (CleanupParticipant p : mine.getContent()) {
			UUID wardId = p.getCleanup().getComplaint().getWardId();
			if (wardId != null && !wardIds.contains(wardId)) {
				wardIds.add(wardId);
			}
		}
		Map<UUID, String> labels = new LinkedHashMap<>();
		for (Ward w : wards.findAllById(wardIds)) {
			labels.put(w.getId(), "Ward %s — %s, %s".formatted(w.getWardId(), w.getWardName(), w.getZoneName()));
		}
		return mine.map(p -> MyCleanupSummary.from(
				p,
				labels.get(p.getCleanup().getComplaint().getWardId()),
				approvedCount(p.getCleanup())));
	}

	@SuppressWarnings("unused")
	private String wardZoneLabel(UUID wardId) {
		if (wardId == null) {
			return null;
		}
		return wards.findById(wardId)
				.map(w -> "Ward %s — %s, %s".formatted(w.getWardId(), w.getWardName(), w.getZoneName()))
				.orElse(null);
	}

	private Complaint findComplaint(String trackingId) {
		return complaints.findByTrackingId(trackingId.trim().toUpperCase())
				.orElseThrow(() -> new NotFoundException("No report found with tracking ID " + trackingId));
	}

	private Cleanup findCleanup(@NonNull UUID cleanupId) {
		return cleanups.findById(cleanupId)
				.orElseThrow(() -> new NotFoundException("No cleanup found with id " + cleanupId));
	}

	private Cleanup activeCleanup(String trackingId) {
		Complaint complaint = findComplaint(trackingId);
		return cleanups.findFirstByComplaint_IdAndStatusIn(
				Objects.requireNonNull(complaint.getId()), ACTIVE_STATUSES)
				.orElseThrow(() -> new ConflictException("This report has no active cleanup"));
	}

	private Cleanup activeCleanupForOwner(String trackingId, Jwt jwt) {
		Cleanup cleanup = activeCleanup(trackingId);
		User caller = accounts.findOrCreate(jwt);
		if (!cleanup.getOwner().getId().equals(caller.getId())) {
			throw new ForbiddenException("Only the cleanup owner can manage participants");
		}
		return cleanup;
	}

	private CleanupParticipant participantForCleanup(Cleanup cleanup, @NonNull UUID participantId) {
		CleanupParticipant participant = participants.findById(participantId)
				.orElseThrow(() -> new NotFoundException("No cleanup participant found with id " + participantId));
		if (!Objects.equals(participant.getCleanup().getId(), cleanup.getId())) {
			throw new NotFoundException("No cleanup participant found with id " + participantId);
		}
		return participant;
	}

	private CleanupInfo info(Cleanup cleanup) {
		List<CleanupParticipantSummary> summaries = participants
				.findAllByCleanup_IdOrderByCreatedAtAsc(Objects.requireNonNull(cleanup.getId()))
				.stream()
				.map(CleanupParticipantSummary::from)
				.toList();
		return CleanupInfo.from(cleanup, summaries);
	}

	private int approvedCount(Cleanup cleanup) {
		return participants
				.findAllByCleanup_IdAndStatusIn(Objects.requireNonNull(cleanup.getId()),
						List.of(CleanupParticipantStatus.APPROVED))
				.size();
	}

	@NonNull
	private static CleanupParticipant approvedParticipant(Cleanup cleanup, User user, User invitedBy, Instant approvedAt) {
		CleanupParticipant participant = new CleanupParticipant();
		participant.setCleanup(cleanup);
		participant.setUser(user);
		participant.setInvitedBy(invitedBy.getId());
		participant.setStatus(CleanupParticipantStatus.APPROVED);
		participant.setApprovedAt(approvedAt == null ? Instant.now() : approvedAt);
		return participant;
	}

	private static String blankToNull(String value) {
		return (value == null || value.isBlank()) ? null : value.trim();
	}

	/**
	 * Admin is verify-only (see {@code AdminCleanupController}) — an admin who
	 * could also accept and clean issues would be judging their own work.
	 * Enforced here, not just hidden in the UI, so a valid admin token calling
	 * this endpoint directly is rejected regardless of what any client sends.
	 */
	private static void requireNotAdmin(User caller, String message) {
		if (caller.getRole() == UserRole.ADMIN) {
			throw new ForbiddenException(message);
		}
	}
}
