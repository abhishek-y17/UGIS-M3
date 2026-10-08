package com.ugis.backend.points;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ugis.backend.user.AccountService;

/**
 * The signed-in citizen's own total points and tier.
 *
 * <p>Separate from the leaderboard on purpose: a personal standing is not a
 * paginated top-N concern, and scanning pages to find "me" would fail for
 * anyone outside the current slice.
 */
@RestController
public class MyPointsController {

	private final AccountService accounts;
	private final PointsService points;

	public MyPointsController(AccountService accounts, PointsService points) {
		this.accounts = accounts;
		this.points = points;
	}

	@GetMapping("/api/points/me")
	public PointsService.MyStanding me(@AuthenticationPrincipal Jwt jwt) {
		return points.myStanding(accounts.findOrCreate(jwt).getId());
	}
}
