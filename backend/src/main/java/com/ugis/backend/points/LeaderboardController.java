package com.ugis.backend.points;

import java.util.UUID;

import org.springframework.http.MediaType;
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
 * <p>Not cached. A leaderboard that lags is a leaderboard people stop trusting,
 * and the query is a grouped aggregate over a table that is currently tiny.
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
	@GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
	public LeaderboardPage leaderboard(
			@RequestParam(required = false) String zoneKey,
			@RequestParam(required = false) UUID wardId,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {

		int safePage = Math.max(page, 0);
		int safeSize = Math.clamp(size, 1, MAX_SIZE);

		// Ward wins if both are supplied — it is the narrower of the two, so it
		// is the less surprising interpretation of a contradictory request.
		if (wardId != null) {
			return points.byWard(wardId, safePage, safeSize);
		}
		if (zoneKey != null && !zoneKey.isBlank()) {
			return points.byZone(zoneKey.trim(), safePage, safeSize);
		}
		return points.overall(safePage, safeSize == 0 ? DEFAULT_SIZE : safeSize);
	}
}
