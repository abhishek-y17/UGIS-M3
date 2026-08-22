package com.ugis.backend.security;

import java.util.Map;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Proves Supabase JWT verification works, in isolation, before any real
 * endpoint is gated behind it (Phase 7 — see docs/AuthDesign.md).
 *
 * <p>{@code /api/auth/ping} exists for exactly one purpose: a valid
 * Supabase-issued token gets a 200 back with its own subject; anything else —
 * missing, expired, tampered, wrongly-signed, wrong-issuer — gets a 401 from
 * {@link SecurityConfig}'s filter chain before this method ever runs.
 */
@RestController
public class AuthController {

	@GetMapping("/api/auth/ping")
	public Map<String, String> ping(@AuthenticationPrincipal Jwt jwt) {
		return Map.of("sub", jwt.getSubject());
	}
}
