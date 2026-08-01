package com.ugis.backend.complaint;

/**
 * Mirrors the {@code issue_type} Postgres enum. The CV service (Phase 3) will
 * predict these; until then the reporter picks one. OTHER is the fallback so
 * classification can never block a submission.
 */
public enum IssueType {
	POTHOLE,
	GARBAGE,
	SEWAGE,
	DRAINAGE,
	STREETLIGHT,
	OTHER
}
