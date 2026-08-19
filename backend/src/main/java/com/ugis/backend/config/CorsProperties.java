package com.ugis.backend.config;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Which origins may call the API directly (roadmap 8.2 — de-risking deploy).
 *
 * <p>The app itself no longer needs this: the frontend proxies {@code /api}
 * and {@code /uploads} through its own origin (D-23). These patterns exist
 * only so the API stays callable directly from a browser during development —
 * including from a phone on the same LAN, whose address isn't known ahead of
 * time, hence patterns rather than fixed origins.
 *
 * <p>The default covers every private LAN range plus localhost, which is
 * permissive by design for local development. A real deployment must
 * override {@code app.cors.allowed-origin-patterns} (env var
 * {@code CORS_ALLOWED_ORIGINS}, comma-separated) to the handful of origins
 * that actually need direct access — most deployments need none at all, since
 * the proxy means CORS is off the critical path in production the same way it
 * is locally.
 *
 * @param allowedOriginPatterns comma-separated origin patterns; see
 *                               {@code CorsRegistry.allowedOriginPatterns}
 */
@ConfigurationProperties(prefix = "app.cors")
public record CorsProperties(List<String> allowedOriginPatterns) {
}
