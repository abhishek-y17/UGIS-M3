package com.ugis.backend.points;

import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.ugis.backend.points.PointsLedgerRepository.LeaderboardRow;
import com.ugis.backend.points.dto.LeaderboardEntry;
import com.ugis.backend.points.dto.LeaderboardPage;

import lombok.extern.slf4j.Slf4j;

/**
 * Awards points and computes standings (roadmap 6.3, 6.4).
 *
 * <h2>Integrity gap, stated plainly</h2>
 *
 * <p>{@link PointsAction#REPORT_SUBMITTED} is awarded on submission with no
 * check that the report is genuine, because the thing that would check it — the
 * CV service in Phase 3 — does not exist. A fabricated report earns the same +10
 * as a real one today. This is a known, temporary hole, not an oversight, and
 * it is why {@link PointsAction#REPORT_CONFIRMED_GENUINE} is defined as a
 * separate award rather than a precondition: when classification lands, the
 * honest fix is to gate that bonus and to issue negative corrections against
 * submissions the classifier rejects, both of which this ledger already
 * supports without a schema change.
 */
@Service
@Slf4j
public class PointsService {

	private final PointsLedgerRepository ledger;

	public PointsService(PointsLedgerRepository ledger) {
		this.ledger = ledger;
	}

	/**
	 * Records the award for a newly filed report.
	 *
	 * <p>No {@code @Transactional} of its own, deliberately. It is called from
	 * inside {@code ComplaintService.create}, and joining that caller's
	 * transaction is the whole requirement: the complaint and its award commit
	 * together or not at all. Annotating this {@code REQUIRES_NEW} — or letting
	 * it run outside a transaction — would allow a complaint to exist with no
	 * points, or points with no complaint.
	 *
	 * <p>Does nothing for an anonymous report. There is no user to credit, and
	 * inventing one to make the leaderboard look busier would be exactly the
	 * fabrication this project refuses everywhere else.
	 *
	 * @param userId      the reporter, or null if the report was anonymous
	 * @param complaintId the report just created
	 */
	public void awardReportSubmitted(UUID userId, UUID complaintId) {
		if (userId == null) {
			return;
		}
		// Bound to a local rather than passed inline: save() is the generic
		// <S extends T> S save(S) inherited from CrudRepository, and JDT's null
		// analysis does not reliably carry a @NonNull return through a generic
		// type-variable call site even though both sides are annotated non-null
		// (same class of false positive as D-54 in NominatimClient).
		PointsLedger award = PointsLedger.award(userId, PointsAction.REPORT_SUBMITTED, complaintId);
		ledger.save(award);
		log.debug("Awarded {} points to {} for report {}",
				PointsAction.REPORT_SUBMITTED.points(), userId, complaintId);
	}

	/**
	 * Records the award for a verified cleanup. Called only from
	 * {@code CleanupService.verify} — see {@link PointsAction#ISSUE_RESOLVED} for
	 * why this is the only party who can ever receive it: {@code ownerId} comes
	 * from the cleanup's {@code owner_user_id}, a foreign key into {@code users},
	 * never from the free-text {@code participant_names}.
	 *
	 * <p>No {@code @Transactional} of its own, for the same reason as
	 * {@link #awardReportSubmitted}: it joins the caller's transaction, so the
	 * complaint's move to RESOLVED and this award commit together or not at all.
	 *
	 * @param ownerId     the cleanup's owner — never null; accepting a cleanup
	 *                    requires an identified account, so there is always
	 *                    someone to credit here, unlike an anonymous report
	 * @param complaintId the complaint that was cleaned
	 */
	public void awardIssueResolved(UUID ownerId, UUID complaintId) {
		if (ownerId == null) {
			log.warn("awardIssueResolved called with no owner for complaint {}", complaintId);
			return;
		}
		PointsLedger award = PointsLedger.award(ownerId, PointsAction.ISSUE_RESOLVED, complaintId);
		ledger.save(award);
		log.debug("Awarded {} points to cleanup owner {} for complaint {}",
				PointsAction.ISSUE_RESOLVED.points(), ownerId, complaintId);
	}

	/**
	 * Records the award for the citizen whose report got resolved — who may or
	 * may not be the same person as the cleanup owner. v1 allows self-resolution
	 * (a citizen reports and later cleans their own issue) and pays both awards
	 * when it happens; closing that off needs verified identity strong enough to
	 * tell a citizen apart from a returning stranger, which is a v2 concern (see
	 * docs/PROCESS.md).
	 *
	 * <p>Not {@code @Transactional}, joining the caller's transaction, same as
	 * {@link #awardIssueResolved}.
	 *
	 * @param reporterId  the original reporter, or null if the report was
	 *                    anonymous — anonymous reports earn nothing here either,
	 *                    same rule as {@link #awardReportSubmitted}
	 * @param complaintId the complaint that was resolved
	 */
	public void awardOwnReportResolved(UUID reporterId, UUID complaintId) {
		if (reporterId == null) {
			return;
		}
		PointsLedger award = PointsLedger.award(reporterId, PointsAction.OWN_REPORT_RESOLVED, complaintId);
		ledger.save(award);
		log.debug("Awarded {} points to reporter {} for complaint {} being resolved",
				PointsAction.OWN_REPORT_RESOLVED.points(), reporterId, complaintId);
	}

	@Transactional(readOnly = true)
	public LeaderboardPage overall(int page, int size) {
		List<LeaderboardRow> rows = ledger.overall(size, page * size);
		return LeaderboardPage.of("OVERALL", null, map(rows), page, size,
				ledger.countOverall());
	}

	@Transactional(readOnly = true)
	public LeaderboardPage byZone(String zoneKey, int page, int size) {
		List<LeaderboardRow> rows = ledger.byZone(zoneKey, size, page * size);
		return LeaderboardPage.of("ZONE", zoneKey, map(rows), page, size,
				ledger.countByZone(zoneKey));
	}

	@Transactional(readOnly = true)
	public LeaderboardPage byWard(UUID wardId, int page, int size) {
		List<LeaderboardRow> rows = ledger.byWard(wardId, size, page * size);
		return LeaderboardPage.of("WARD", wardId.toString(), map(rows), page, size,
				ledger.countByWard(wardId));
	}

	private static List<LeaderboardEntry> map(List<LeaderboardRow> rows) {
		return rows.stream().map(LeaderboardEntry::from).toList();
	}
}
