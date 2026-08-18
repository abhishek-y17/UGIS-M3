package com.ugis.backend.cleanup.dto;

import java.time.Instant;
import java.time.LocalDate;

import com.ugis.backend.cleanup.Cleanup;
import com.ugis.backend.cleanup.CleanupStatus;

/**
 * Public view of a complaint's cleanup — deliberately carries the owner's
 * name but never their phone number. Anyone tracking the complaint can see
 * this; the phone is what {@code CleanupService} checks proof submissions
 * against, not something to publish.
 */
public record CleanupInfo(
		CleanupStatus status,
		String ownerName,
		LocalDate plannedDate,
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
				c.getPlannedDate(),
				c.getProofPhotoUrl(),
				c.getParticipantNames(),
				c.getParticipantCount(),
				c.getAcceptedAt(),
				c.getSubmittedAt(),
				c.getVerifiedAt());
	}
}
