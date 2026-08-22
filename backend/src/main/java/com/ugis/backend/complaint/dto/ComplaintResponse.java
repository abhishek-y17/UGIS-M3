package com.ugis.backend.complaint.dto;

import java.time.Instant;
import java.util.List;

import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintStatus;
import com.ugis.backend.complaint.IssueType;

/**
 * Full view of a report, returned when tracking by code.
 *
 * @param wardLabel the ward and zone this report routed to (e.g. "Ward 25 —
 *                  Ashokanagar, West Zone 1"), same attribution the
 *                  leaderboard's zone/ward boards use — or null when the
 *                  report fell outside every ward, or ward lookup is still
 *                  pending
 */
public record ComplaintResponse(
		String trackingId,
		String description,
		IssueType issueType,
		ComplaintStatus status,
		double latitude,
		double longitude,
		String addressText,
		String wardLabel,
		List<String> photoUrls,
		Instant createdAt,
		Instant updatedAt) {

	public static ComplaintResponse from(Complaint c, String wardLabel) {
		return new ComplaintResponse(
				c.getTrackingId(),
				c.getDescription(),
				c.getIssueType(),
				c.getStatus(),
				c.getLocation().getY(),
				c.getLocation().getX(),
				c.getAddressText(),
				wardLabel,
				c.getPhotos().stream().map(p -> p.getPhotoUrl()).toList(),
				c.getCreatedAt(),
				c.getUpdatedAt());
	}
}
