package com.ugis.backend.points;

/**
 * Standing earned from total points (roadmap 6.5).
 *
 * <p>Thresholds live here alongside {@link PointsAction} so the two can be read
 * against each other — a tier boundary is only meaningful in terms of how many
 * reports or cleanups it takes to cross it.
 */
public enum Tier {

	/** Below the first threshold. Also where a negative total lands. */
	ROOKIE(0),

	/** Roughly five reports in. */
	CONTRIBUTOR(50),

	GUARDIAN(200),

	CHAMPION(500);

	private final int minimumPoints;

	Tier(int minimumPoints) {
		this.minimumPoints = minimumPoints;
	}

	public int minimumPoints() {
		return minimumPoints;
	}

	/**
	 * The tier a total falls in.
	 *
	 * <p>Walks downward so the highest matching band wins, and so a total below
	 * zero — possible once corrections exist — resolves to ROOKIE rather than
	 * falling off the bottom of the ladder.
	 */
	public static Tier of(long totalPoints) {
		Tier[] tiers = values();
		for (int i = tiers.length - 1; i >= 0; i--) {
			if (totalPoints >= tiers[i].minimumPoints) {
				return tiers[i];
			}
		}
		return ROOKIE;
	}
}
