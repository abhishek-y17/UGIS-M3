package com.ugis.backend.complaint;

/**
 * Mirrors the {@code issue_type} Postgres enum. The server-side OpenAI service
 * can suggest one of these values, and the reporter can still edit it.
 */
public enum IssueType {
	POTHOLE,
	GARBAGE,
	SEWAGE,
	DRAINAGE,
	FOOTPATH,
	OTHER
}
