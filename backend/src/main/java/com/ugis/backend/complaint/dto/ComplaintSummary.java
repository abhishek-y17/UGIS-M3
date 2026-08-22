package com.ugis.backend.complaint.dto;

import java.time.Instant;

import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintStatus;
import com.ugis.backend.complaint.IssueType;

/**
 * Lightweight row for list and map views. Carries lat/lng so the Phase 2 map
 * can render markers without a second request.
 *
 * @param wardLabel same ward/zone attribution as {@code ComplaintResponse},
 *                  or null when the report is outside every ward or ward
 *                  lookup is still pending
 */
public record ComplaintSummary(
		String trackingId,
		IssueType issueType,
		ComplaintStatus status,
		double latitude,
		double longitude,
		String addressText,
		String wardLabel,
		String thumbnailUrl,
		Instant createdAt) {

	public static ComplaintSummary from(Complaint c, String wardLabel) {
		return new ComplaintSummary(
				c.getTrackingId(),
				c.getIssueType(),
				c.getStatus(),
				c.getLocation().getY(),
				c.getLocation().getX(),
				c.getAddressText(),
				wardLabel,
				c.getPhotos().isEmpty() ? null : c.getPhotos().get(0).getPhotoUrl(),
				c.getCreatedAt());
	}
}
