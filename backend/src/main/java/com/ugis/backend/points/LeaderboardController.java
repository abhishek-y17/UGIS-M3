package com.ugis.backend.points;

import java.time.Duration;
import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.ugis.backend.points.dto.LeaderboardPage;

/**
 * Standings (roadmap 6.4).
 *
 * <p>One endpoint with optional, mutually exclusive filters rather than three
 * paths: the frontend switches between the three boards with a tab, and a single
 * shape means the tab changes one query parameter instead of choosing a
 * different URL and a different response type.
 *
 * <p>Cached for a minute in shared caches only. A leaderboard that lags is a
 * leaderboard people stop trusting, so the window is deliberately short: a
 * minute is under the time it takes to file the next report, and the person who
 * just earned the points sees their own total from {@code /api/points/me},
 * which is never cached. What this does buy is that a grouped aggregate no
 * longer runs on every page view of a board most visitors only read.
 */
@RestController
@RequestMapping("/api/leaderboard")
public class LeaderboardController {

	/**
	 * Enough to be worth reading, small enough that nobody scrolls a thousand
	 * rows on a phone. The cap matters more than the default: an uncapped size
	 * turns one request into a full table aggregate.
	 */
	private static final int DEFAULT_SIZE = 20;
	private static final int MAX_SIZE = 100;

	private final PointsService points;

	public LeaderboardController(PointsService points) {
		this.points = points;
	}

	/**
	 * @param zoneKey {@code corporationId-zone}, e.g. {@code Central-Zone1} —
	 *                the same key the zone boundaries endpoint publishes. Zone
	 *                codes repeat across corporations, so the bare code is not
	 *                a key.
	 * @param wardId  the ward's UUID, as listed by {@code /api/wards/list}
	 */
	/**
	 * Shared-cache only ({@code max-age=0} + {@code s-maxage}), so the browser
	 * always asks and the CDN answers. See {@code ComplaintController.PUBLIC_READ}
	 * for the reasoning and for the endpoints that must never carry this.
	 */
	private static final CacheControl PUBLIC_READ = CacheControl.maxAge(Duration.ZERO)
			.cachePublic()
			.sMaxAge(Duration.ofSeconds(60))
			.staleWhileRevalidate(Duration.ofMinutes(5));

	@GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<LeaderboardPage> leaderboard(
			@RequestParam(required = false) String zoneKey,
			@RequestParam(required = false) UUID wardId,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {

		int safePage = Math.max(page, 0);
		int safeSize = Math.clamp(size, 1, MAX_SIZE);

		// Ward wins if both are supplied — it is the narrower of the two, so it
		// is the less surprising interpretation of a contradictory request.
		LeaderboardPage board;
		if (wardId != null) {
			board = points.byWard(wardId, safePage, safeSize);
		} else if (zoneKey != null && !zoneKey.isBlank()) {
			board = points.byZone(zoneKey.trim(), safePage, safeSize);
		} else {
			board = points.overall(safePage, safeSize == 0 ? DEFAULT_SIZE : safeSize);
		}
		return ResponseEntity.ok().cacheControl(PUBLIC_READ).body(board);
	}
}
