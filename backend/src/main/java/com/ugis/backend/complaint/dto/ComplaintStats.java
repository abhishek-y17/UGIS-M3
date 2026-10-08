package com.ugis.backend.complaint.dto;

import java.util.List;

import com.ugis.backend.complaint.IssueType;

public record ComplaintStats(
		long total,
		long reported,
		long inProgress,
		long resolved,
		List<IssueBreakdown> byIssue) {

	public record IssueBreakdown(
			IssueType issueType,
			long total,
			long active,
			long reported,
			long inProgress,
			long resolved) {
	}
}
