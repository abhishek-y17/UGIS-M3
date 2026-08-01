package com.ugis.backend.complaint.dto;

import java.time.Instant;

import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintStatus;
import com.ugis.backend.complaint.IssueType;

/**
 * Lightweight row for list and map views. Carries lat/lng so the Phase 2 map
 * can render markers without a second request.
 */
public record ComplaintSummary(
		String trackingId,
		IssueType issueType,
		ComplaintStatus status,
		double latitude,
		double longitude,
		String addressText,
		String thumbnailUrl,
		Instant createdAt) {

	public static ComplaintSummary from(Complaint c) {
		return new ComplaintSummary(
				c.getTrackingId(),
				c.getIssueType(),
				c.getStatus(),
				c.getLocation().getY(),
				c.getLocation().getX(),
				c.getAddressText(),
				c.getPhotos().isEmpty() ? null : c.getPhotos().get(0).getPhotoUrl(),
				c.getCreatedAt());
	}
}
