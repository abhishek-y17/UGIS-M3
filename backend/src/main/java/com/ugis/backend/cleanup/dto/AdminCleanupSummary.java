package com.ugis.backend.cleanup.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import com.ugis.backend.cleanup.Cleanup;
import com.ugis.backend.complaint.Complaint;

/**
 * What an admin needs to decide verify-or-reject: the proof photo alongside
 * the original complaint's photos and description, and the owner's phone —
 * unlike {@link CleanupInfo}, this is an internal tool, not something shown to
 * other citizens, so there's no reason to withhold it.
 */
public record AdminCleanupSummary(
		UUID cleanupId,
		String complaintTrackingId,
		String complaintDescription,
		List<String> complaintPhotoUrls,
		String ownerName,
		String ownerPhone,
		String plannedDate,
		String proofPhotoUrl,
		String participantNames,
		Integer participantCount,
		Instant acceptedAt,
		Instant submittedAt) {

	public static AdminCleanupSummary from(Cleanup c) {
		Complaint complaint = c.getComplaint();
		return new AdminCleanupSummary(
				c.getId(),
				complaint.getTrackingId(),
				complaint.getDescription(),
				complaint.getPhotos().stream().map(p -> p.getPhotoUrl()).toList(),
				c.getOwner().getName(),
				c.getOwner().getPhone(),
				c.getPlannedDate() == null ? null : c.getPlannedDate().toString(),
				c.getProofPhotoUrl(),
				c.getParticipantNames(),
				c.getParticipantCount(),
				c.getAcceptedAt(),
				c.getSubmittedAt());
	}
}
