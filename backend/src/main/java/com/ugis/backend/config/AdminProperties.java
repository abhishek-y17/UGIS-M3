package com.ugis.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The v1 admin gate: a single shared secret, not a login.
 *
 * <p>There is no user role, no session and no auth system anywhere in this
 * app yet (Phase 7). {@link AdminKeyInterceptor} checks {@code key} against an
 * {@code X-Admin-Key} header on every {@code /api/admin/**} request so that
 * verifying a cleanup and awarding its points isn't reachable by any
 * unauthenticated client by accident — it is deliberately not stronger than
 * that, and must not be mistaken for real access control.
 *
 * @param key the shared secret; a blank value disables every admin endpoint
 *            rather than leaving them open, so a deployment that forgets to
 *            set it fails closed
 */
@ConfigurationProperties(prefix = "app.admin")
public record AdminProperties(String key) {
}
