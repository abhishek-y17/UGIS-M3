package com.ugis.backend.cleanup;

import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CleanupRepository extends JpaRepository<Cleanup, UUID> {

	/**
	 * The most recent cleanup row for a complaint, of any status — what a
	 * citizen viewing the complaint should see: the active lock if one exists,
	 * who resolved it if it's done, or nothing at all. A REJECTED row here just
	 * means no one has re-accepted yet; the complaint itself is REPORTED again.
	 */
	Optional<Cleanup> findFirstByComplaint_IdOrderByAcceptedAtDesc(UUID complaintId);

	/** The one active (ACCEPTED or PROOF_SUBMITTED) lock on a complaint, if any. */
	Optional<Cleanup> findFirstByComplaint_IdAndStatusIn(UUID complaintId, Collection<CleanupStatus> statuses);

	/** The admin queue: proofs waiting for a human to look at them, oldest first. */
	@EntityGraph(attributePaths = {"complaint", "complaint.photos", "owner"})
	Page<Cleanup> findByStatusOrderBySubmittedAtAsc(CleanupStatus status, Pageable pageable);

	/** 7.5 — one citizen's own cleanups, newest first, for the profile's "my activity" view. */
	@EntityGraph(attributePaths = "complaint")
	Page<Cleanup> findAllByOwner_IdOrderByAcceptedAtDesc(UUID ownerId, Pageable pageable);
}
