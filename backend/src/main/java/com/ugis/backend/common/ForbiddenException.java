package com.ugis.backend.common;

/**
 * Thrown when the caller is authenticated but not allowed to perform the
 * action; mapped to HTTP 403. Used when a cleanup-proof submission comes from
 * someone other than the cleanup's owner — see {@code CleanupService}.
 * Missing/invalid authentication and insufficient role are handled by Spring
 * Security itself (401/403) before a request ever reaches application code.
 */
public class ForbiddenException extends RuntimeException {

	public ForbiddenException(String message) {
		super(message);
	}
}
