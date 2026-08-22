package com.ugis.backend.user;

/**
 * An account's access level (Phase 7). {@link #ADMIN} is what
 * {@code SupabaseJwtAuthenticationConverter} grants {@code ROLE_ADMIN} for,
 * replacing the old shared {@code X-Admin-Key}.
 */
public enum UserRole {
	USER,
	ADMIN
}
