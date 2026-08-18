package com.ugis.backend.points.dto;

import java.util.List;

/**
 * A page of standings.
 *
 * @param scope        which board this is — OVERALL, ZONE or WARD
 * @param filter       the zone key or ward id this was narrowed to, else null
 * @param entries      the page
 * @param page         zero-based
 * @param totalEntries citizens with at least one ledger row on this board
 */
public record LeaderboardPage(
		String scope,
		String filter,
		List<LeaderboardEntry> entries,
		int page,
		int size,
		long totalEntries,
		int totalPages,
		boolean hasMore) {

	public static LeaderboardPage of(String scope, String filter,
			List<LeaderboardEntry> entries, int page, int size, long totalEntries) {

		int totalPages = size == 0 ? 0 : (int) Math.ceil((double) totalEntries / size);
		return new LeaderboardPage(
				scope, filter, entries, page, size, totalEntries, totalPages,
				(long) (page + 1) * size < totalEntries);
	}
}
