package com.ugis.backend.points;

/**
 * What a citizen can earn points for, and how many (roadmap 6.3).
 *
 * <p>The single place point values are defined. Nothing else in the codebase
 * should contain a bare number that means "points" — a value duplicated at the
 * award site and the display site is a value that will eventually disagree with
 * itself, and a scoring system that disagrees with itself is worse than no
 * scoring system.
 *
 * <p>Most of these are <em>designed but dormant</em>. They exist because the
 * ledger must be able to record them the day the flow that earns them ships,
 * and because a Postgres enum needs a migration to gain a value. {@link #live}
 * says which are actually issued today, so "nothing awards this yet" is a fact
 * in the type rather than tribal knowledge.
 */
public enum PointsAction {

	/**
	 * A report was filed. The only action issued today.
	 *
	 * <p>Not gated on the report being genuine — the CV service that would
	 * establish that is Phase 3 and does not exist. See {@link PointsService}.
	 */
	REPORT_SUBMITTED(10, true),

	/**
	 * The CV service judged an uploaded photo to genuinely show the reported
	 * issue. Dormant: needs Phase 3.
	 *
	 * <p>Deliberately a separate, smaller award rather than a condition on
	 * {@link #REPORT_SUBMITTED}. Filing takes effort whatever the classifier
	 * later concludes, and a citizen whose real pothole is misclassified should
	 * lose the bonus, not the base.
	 */
	REPORT_CONFIRMED_GENUINE(5, false),

	/**
	 * An issue was cleaned and an admin verified the proof. The largest award:
	 * doing the work is worth more than reporting it. Issued by
	 * {@code PointsService.awardIssueResolved}, called only from
	 * {@code CleanupService.verify} — never on submission, only on admin
	 * verification.
	 *
	 * <p><strong>v1 scope:</strong> only the locked cleanup owner — a verified
	 * account — earns this. Other participants may be recorded as free-text
	 * names for display and certificates, but names are not accounts and cannot
	 * receive points: awarding to a typed name lets one verified device clean an
	 * issue once and add arbitrarily many invented names to multiply the award.
	 * Locking the award to the one verified party closes that off entirely,
	 * rather than trying to detect it after the fact.
	 *
	 * <p><strong>Deferred to v2:</strong> a formal in-app "join" where other app
	 * users join a cleanup as verified accounts before resolution, each then
	 * earning this award individually. That closes the exploit the same way —
	 * only real accounts, never typed names, can receive points — while letting
	 * genuine group cleanups pay out to everyone who took part. Revisit once
	 * auth / verified identity (Phase 7) is solid.
	 */
	ISSUE_RESOLVED(30, true),

	/**
	 * The citizen who filed a report that has now been resolved — who may or may
	 * not be the same person as the cleanup owner. v1 deliberately allows
	 * self-resolution (report it, then clean it yourself) and pays both awards
	 * when that happens; telling a genuine returning citizen apart from someone
	 * farming both awards needs identity stronger than a phone number, which is
	 * a v2 concern once Phase 7 lands, not something worth half-solving now.
	 */
	OWN_REPORT_RESOLVED(5, true),

	/**
	 * A cleanup task was accepted. Worth zero points, on purpose.
	 *
	 * <p>Recorded because accepting a task is a real event the ledger should
	 * carry — it is how "who took this on" gets answered — but paying for it
	 * would reward claiming work rather than finishing it. The points arrive
	 * with {@link #ISSUE_RESOLVED}. Dormant: needs Phase 5.
	 */
	CLEANUP_ACCEPTED(0, false);

	private final int points;
	private final boolean live;

	PointsAction(int points, boolean live) {
		this.points = points;
		this.live = live;
	}

	/** Points awarded. Always the positive award; corrections negate at the call site. */
	public int points() {
		return points;
	}

	/** True if some code path actually issues this today. */
	public boolean isLive() {
		return live;
	}
}
