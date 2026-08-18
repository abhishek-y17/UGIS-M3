package com.ugis.backend.common;

/**
 * Thrown when the caller is not allowed to perform the action; mapped to HTTP 403.
 *
 * <p>Used for two unrelated things that happen to share a status code: the
 * admin-key gate on {@code /api/admin/**}, and a cleanup-proof submission whose
 * phone number doesn't match the cleanup's owner. Neither is real
 * authentication — see {@code AdminKeyInterceptor} and {@code CleanupService}.
 */
public class ForbiddenException extends RuntimeException {

	public ForbiddenException(String message) {
		super(message);
	}
}
