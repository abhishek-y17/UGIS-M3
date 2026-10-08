package com.ugis.backend.points;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.ugis.backend.complaint.ComplaintRepository;
import com.ugis.backend.complaint.ComplaintService;
import com.ugis.backend.complaint.IssueType;
import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.support.AbstractIntegrationTest;
import com.ugis.backend.support.TestJwts;

/**
 * Roadmap 6.3 - that filing a report awards points, exactly once, atomically.
 *
 * <p>Runs against the real database. Every test here is either transactional
 * by inheriting {@link AbstractIntegrationTest} (rolled back by the test
 * framework) or ends in a rollback of its own, so the suite leaves no rows
 * behind - this project ships an empty database on purpose, and a test that
 * seeded it would be the first crack in that.
 */
class PointsAwardIntegrationTest extends AbstractIntegrationTest {

	/** Inside a real GBA ward, so the report routes rather than landing OUTSIDE. */
	private static final double MG_ROAD_LAT = 12.9756;
	private static final double MG_ROAD_LNG = 77.6068;

	@Autowired
	private ComplaintService complaintService;

	@Autowired
	private ComplaintRepository complaints;

	@Autowired
	private PointsLedgerRepository ledger;

	@Autowired
	private PointsService points;

	@MockitoSpyBean
	private PointsLedgerRepository ledgerSpy;

	private static CreateComplaintRequest request() {
		return new CreateComplaintRequest(
				"A description long enough to satisfy the ten character minimum.",
				IssueType.POTHOLE,
				MG_ROAD_LAT,
				MG_ROAD_LNG,
				"Test address",
				null);
	}

	@Test
	void reportWritesExactlyOneAward() {
		ComplaintResponse created = complaintService.create(request(), testPhoto(),TestJwts.newUser());

		UUID complaintId = Objects.requireNonNull(
				complaints.findByTrackingId(created.trackingId()).orElseThrow().getId());
		List<PointsLedger> rows = ledger.findAll().stream()
				.filter(row -> complaintId.equals(row.getRelatedComplaintId()))
				.toList();

		assertThat(rows).hasSize(1);
		PointsLedger award = rows.get(0);
		assertThat(award.getActionType()).isEqualTo(PointsAction.REPORT_SUBMITTED);
		// The value comes from the enum, not a literal here - a test that
		// hard-codes 10 stops noticing when the two definitions diverge.
		assertThat(award.getPoints()).isEqualTo(PointsAction.REPORT_SUBMITTED.points());
		assertThat(award.getRelatedComplaintId()).isEqualTo(complaintId);
	}

	@Test
	void awardCarriesTheDefinedValue() {
		assertThat(PointsAction.REPORT_SUBMITTED.points()).isEqualTo(10);
		assertThat(PointsAction.REPORT_SUBMITTED.isLive()).isTrue();

		// CLEANUP_ACCEPTED is deliberately never issued; points arrive when an
		// admin verifies submitted proof.
		assertThat(PointsAction.CLEANUP_ACCEPTED.isLive()).isFalse();

		// Phase 5 (cleanups) wired these up - see CleanupFlowIntegrationTest.
		assertThat(PointsAction.ISSUE_RESOLVED.isLive()).isTrue();
		assertThat(PointsAction.OWN_REPORT_RESOLVED.isLive()).isTrue();
	}

	@Test
	void myStandingReturnsTheUsersTotalAndTier() {
		Jwt reporter = TestJwts.newUser();
		ComplaintResponse first = complaintService.create(request(), testPhoto(),reporter);
		ComplaintResponse second = complaintService.create(request(), testPhoto(),reporter);

		UUID reporterId = complaints.findByTrackingId(first.trackingId())
				.orElseThrow()
				.getUser()
				.getId();

		assertThat(complaints.findByTrackingId(second.trackingId())).isPresent();
		assertThat(points.myStanding(reporterId).totalPoints())
				.isEqualTo(2L * PointsAction.REPORT_SUBMITTED.points());
		assertThat(points.myStanding(reporterId).tier()).isEqualTo(Tier.ROOKIE);
	}

	/**
	 * The atomicity requirement, tested from the side that can actually fail.
	 *
	 * <p>Deliberately opts out of {@link AbstractIntegrationTest}'s
	 * transaction with {@code Propagation.NOT_SUPPORTED}: the framework's
	 * automatic rollback would hide whether the application rolled back on its
	 * own. The ledger insert is forced to throw, and the complaint must not
	 * survive it - a report that saved while its award did not would leave the
	 * ledger a permanently incomplete record of what happened, with no way to
	 * tell which reports were missed. Because nothing rolls this one back
	 * automatically, the assertions below are also the proof that it leaves no
	 * residue: they fail if either table gained a row.
	 */
	// Unlike the generics false positive fixed in PointsService, this one is
	// real: ArgumentMatchers.any(Class) returns Primitives.defaultValue(...),
	// which for a reference type is genuinely null (confirmed in the Mockito
	// bytecode) - it exists only as a placeholder consumed by the matcher
	// registration; `save()`'s real body never runs in this stub, so nothing is
	// ever handed a null PointsLedger. Suppressing on the local variable alone
	// does not reach this: JDT's null-flow tracking follows the variable past
	// its declaration, so the warning only relocates to wherever it is next
	// used. A statement cannot carry @SuppressWarnings in Java, and this method
	// exists for exactly this one stub, so the method is the smallest scope
	// available.
	@SuppressWarnings("null")
	@Test
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	void aFailedAwardRollsBackTheReport() {
		long complaintsBefore = complaints.count();
		long ledgerBefore = ledger.count();

		doThrow(new IllegalStateException("ledger unavailable"))
				.when(ledgerSpy).save(any(PointsLedger.class));

		assertThatThrownBy(() -> complaintService.create(request(), testPhoto(),TestJwts.newUser()))
				.isInstanceOf(IllegalStateException.class);

		assertThat(complaints.count()).isEqualTo(complaintsBefore);
		assertThat(ledger.count()).isEqualTo(ledgerBefore);
	}
}
