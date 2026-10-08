package com.ugis.backend.cleanup.dto;

import java.time.Instant;

import com.ugis.backend.cleanup.Cleanup;
import com.ugis.backend.cleanup.CleanupParticipant;
import com.ugis.backend.cleanup.CleanupParticipantStatus;
import com.ugis.backend.cleanup.CleanupStatus;
import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintStatus;
import com.ugis.backend.complaint.IssueType;

/**
 * One cleanup the caller owns, for the profile's "my activity" view (roadmap
 * 7.5). Self-scoped by construction — see {@code CleanupService#mine} — so
 * this never carries another citizen's cleanups.
 */
public record MyCleanupSummary(
		String complaintTrackingId,
		IssueType complaintIssueType,
		ComplaintStatus complaintStatus,
		String wardLabel,
		CleanupStatus cleanupStatus,
		CleanupParticipantStatus participantStatus,
		boolean owner,
		Instant plannedAt,
		Integer participantCount,
		Instant acceptedAt,
		Instant submittedAt,
		Instant verifiedAt) {

	public static MyCleanupSummary from(Cleanup c, String wardLabel) {
		Complaint complaint = c.getComplaint();
		return new MyCleanupSummary(
				complaint.getTrackingId(),
				complaint.getIssueType(),
				complaint.getStatus(),
				wardLabel,
				c.getStatus(),
				CleanupParticipantStatus.APPROVED,
				true,
				c.getPlannedAt(),
				c.getParticipantCount(),
				c.getAcceptedAt(),
				c.getSubmittedAt(),
				c.getVerifiedAt());
	}

	public static MyCleanupSummary from(CleanupParticipant participant, String wardLabel, Integer participantCount) {
		Cleanup c = participant.getCleanup();
		Complaint complaint = c.getComplaint();
		return new MyCleanupSummary(
				complaint.getTrackingId(),
				complaint.getIssueType(),
				complaint.getStatus(),
				wardLabel,
				c.getStatus(),
				participant.getStatus(),
				c.getOwner().getId().equals(participant.getUser().getId()),
				c.getPlannedAt(),
				participantCount,
				c.getAcceptedAt(),
				c.getSubmittedAt(),
				c.getVerifiedAt());
	}
}
