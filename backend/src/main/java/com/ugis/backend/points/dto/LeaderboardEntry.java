package com.ugis.backend.points.dto;

import java.util.UUID;

import com.ugis.backend.points.PointsLedgerRepository.LeaderboardRow;
import com.ugis.backend.points.Tier;

/**
 * One place on a leaderboard.
 *
 * <p>Carries the user's name and nothing else identifying. The phone number is
 * the only other thing on a user record and it is what identifies a real person
 * — a public board must never be a directory.
 */
public record LeaderboardEntry(
		long rank,
		UUID userId,
		String name,
		long points,
		Tier tier) {

	public static LeaderboardEntry from(LeaderboardRow row) {
		return new LeaderboardEntry(
				row.getRankPosition(),
				row.getUserId(),
				row.getDisplayName(),
				row.getTotalPoints(),
				// Computed here rather than stored or sent by the client, so the
				// thresholds have exactly one definition (see Tier).
				Tier.of(row.getTotalPoints()));
	}
}
