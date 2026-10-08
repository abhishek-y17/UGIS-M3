package com.ugis.backend.points;

/**
 * What a citizen can earn points for, and how many.
 */
public enum PointsAction {

	/** A report was filed. */
	REPORT_SUBMITTED(10, true),

	/**
	 * An issue was cleaned and an admin verified the proof. Issued only from
	 * {@code CleanupService.verify}, never on accept or proof submission.
	 */
	ISSUE_RESOLVED(30, true),

	/**
	 * The citizen who filed a report that has now been resolved.
	 */
	OWN_REPORT_RESOLVED(5, true),

	/**
	 * A cleanup task was accepted. Recorded as a defined action but not awarded.
	 */
	CLEANUP_ACCEPTED(0, false);

	private final int points;
	private final boolean live;

	PointsAction(int points, boolean live) {
		this.points = points;
		this.live = live;
	}

	public int points() {
		return points;
	}

	public boolean isLive() {
		return live;
	}
}
