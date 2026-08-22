package com.ugis.backend.cleanup.dto;

import java.time.Instant;

/**
 * Locking a cleanup is authenticated only (Phase 7) — the owner is whoever
 * the caller's JWT resolves to (see {@code CleanupController#accept}), so
 * there is nothing identity-related left to carry in the body.
 *
 * <p>{@code plannedAt} carries a real time-of-day, not just a date, so other
 * citizens viewing the locked complaint know exactly when the owner intends
 * to show up and can choose to join.
 */
public record AcceptCleanupRequest(Instant plannedAt) {
}
