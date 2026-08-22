package com.ugis.backend.user;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ugis.backend.user.dto.ProfileResponse;

/**
 * A logged-in citizen's own account (Phase 7 — see docs/AuthDesign.md).
 * Authenticated only. This is also the frontend's natural "sync after login"
 * call — the first time it's hit for a given Supabase identity is exactly
 * {@link AccountService}'s "first authenticated request" moment, though in
 * practice the account usually already exists by then, created the moment
 * any other authenticated call ran first.
 */
@RestController
public class ProfileController {

	private final AccountService accounts;

	public ProfileController(AccountService accounts) {
		this.accounts = accounts;
	}

	@GetMapping("/api/profile")
	public ProfileResponse me(@AuthenticationPrincipal Jwt jwt) {
		return ProfileResponse.from(accounts.findOrCreate(jwt));
	}
}
