package com.ugis.backend.cleanup.dto;

import java.time.Instant;

import com.ugis.backend.cleanup.Cleanup;
import com.ugis.backend.cleanup.CleanupStatus;

/**
 * Public view of a complaint's cleanup — deliberately carries the owner's
 * name but never their phone number. Anyone tracking the complaint can see
 * this; the phone is what {@code CleanupService} checks proof submissions
 * against, not something to publish.
 *
 * <p>{@code plannedAt} is shown to other citizens for as long as the cleanup
 * is locked but not yet resolved, so someone viewing the report can see when
 * the owner intends to clean it and decide whether to join.
 */
public record CleanupInfo(
		CleanupStatus status,
		String ownerName,
		Instant plannedAt,
		String proofPhotoUrl,
		String participantNames,
		Integer participantCount,
		Instant acceptedAt,
		Instant submittedAt,
		Instant verifiedAt) {

	public static CleanupInfo from(Cleanup c) {
		return new CleanupInfo(
				c.getStatus(),
				c.getOwner().getName(),
				c.getPlannedAt(),
				c.getProofPhotoUrl(),
				c.getParticipantNames(),
				c.getParticipantCount(),
				c.getAcceptedAt(),
				c.getSubmittedAt(),
				c.getVerifiedAt());
	}
}
