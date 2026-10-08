package com.ugis.backend.points;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.jwt.Jwt;

import com.ugis.backend.complaint.ComplaintService;
import com.ugis.backend.complaint.IssueType;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.points.dto.LeaderboardEntry;
import com.ugis.backend.points.dto.LeaderboardPage;
import com.ugis.backend.support.AbstractIntegrationTest;
import com.ugis.backend.support.TestJwts;

/**
 * Roadmap 6.4 — that the standings SQL ranks, tiers and attributes correctly.
 *
 * <p>Every test inherits {@link AbstractIntegrationTest}'s transaction and is
 * therefore rolled back. That is the only honest way to exercise a
 * leaderboard in a project that refuses seeded data: the rows exist for the
 * length of an assertion and never reach a board anyone can see.
 *
 * <p>Coordinates are real ward interior points, taken from the loaded boundary
 * set, so ward and zone attribution is exercised against the same
 * {@code ST_Contains} routing production uses rather than a stubbed ward id.
 */
class LeaderboardQueryIntegrationTest extends AbstractIntegrationTest {

	/** Interior points of wards in two genuinely different zones. */
	private static final double ZONE_A_LAT = 12.947264;
	private static final double ZONE_A_LNG = 77.636419;
	private static final String ZONE_A_KEY = "1-Zone1";

	private static final double ZONE_B_LAT = 12.945886;
	private static final double ZONE_B_LNG = 77.583515;
	private static final String ZONE_B_KEY = "1-Zone2";

	@Autowired
	private ComplaintService complaints;

	@Autowired
	private PointsService points;

	private void report(Jwt reporter, double lat, double lng) {
		complaints.create(new CreateComplaintRequest(
				"A description long enough to satisfy the minimum length rule.",
				IssueType.POTHOLE, lat, lng, "Test address", null), testPhoto(), reporter);
	}

	@Test
	void ranksByTotalPointsAndComputesTier() {
		Jwt threeReports = TestJwts.of(UUID.randomUUID(), "three-reports@example.test", "Three Reports");
		Jwt oneReport = TestJwts.of(UUID.randomUUID(), "one-report@example.test", "One Report");
		report(threeReports, ZONE_A_LAT, ZONE_A_LNG);
		report(threeReports, ZONE_A_LAT, ZONE_A_LNG);
		report(threeReports, ZONE_A_LAT, ZONE_A_LNG);
		report(oneReport, ZONE_A_LAT, ZONE_A_LNG);

		LeaderboardPage board = points.overall(0, 100);

		assertThat(board.scope()).isEqualTo("OVERALL");
		assertThat(board.entries()).hasSizeGreaterThanOrEqualTo(2);

		// Looked up by name, not position: this runs against the real database
		// (see the class javadoc), which may already hold other citizens' real,
		// legitimately-earned points — a positional board.entries().get(0)
		// assumption would be fragile against exactly that activity.
		LeaderboardEntry top = entryFor(board, "Three Reports");
		LeaderboardEntry second = entryFor(board, "One Report");

		assertThat(top.points()).isEqualTo(3L * PointsAction.REPORT_SUBMITTED.points());
		// 30 points sits in the first band, which is the honest state of a
		// leaderboard whose only live action is worth 10.
		assertThat(top.tier()).isEqualTo(Tier.ROOKIE);
		assertThat(second.points()).isEqualTo(PointsAction.REPORT_SUBMITTED.points());
		// More points must mean a strictly better (numerically lower) rank —
		// the RANK() semantics under test — without assuming these two occupy
		// the board's absolute top two positions.
		assertThat(top.rank()).isLessThan(second.rank());
	}

	@Test
	void tiedScoresShareARank() {
		report(TestJwts.of(UUID.randomUUID(), "tied-one@example.test", "Tied One"), ZONE_A_LAT, ZONE_A_LNG);
		report(TestJwts.of(UUID.randomUUID(), "tied-two@example.test", "Tied Two"), ZONE_A_LAT, ZONE_A_LNG);

		LeaderboardPage board = points.overall(0, 100);

		// RANK(), not ROW_NUMBER(): two citizens on the same score are joint, and
		// numbering them differently would invent a distinction the data lacks.
		// Looked up by name rather than position — see ranksByTotalPointsAndComputesTier
		// for why: this runs against the real database, which may hold other rows.
		assertThat(entryFor(board, "Tied One").rank()).isEqualTo(entryFor(board, "Tied Two").rank());
	}

	/**
	 * The attribution rule that matters: a citizen active in two zones scores
	 * separately on each board, and the sum only on the overall board.
	 */
	@Test
	void zoneBoardCountsOnlyPointsEarnedInThatZone() {
		Jwt splitAcrossZones = TestJwts.of(UUID.randomUUID(), "split@example.test", "Split Across Zones");
		report(splitAcrossZones, ZONE_A_LAT, ZONE_A_LNG);
		report(splitAcrossZones, ZONE_A_LAT, ZONE_A_LNG);
		report(splitAcrossZones, ZONE_B_LAT, ZONE_B_LNG);

		int perReport = PointsAction.REPORT_SUBMITTED.points();

		LeaderboardEntry inA = entryFor(points.byZone(ZONE_A_KEY, 0, 20), "Split Across Zones");
		LeaderboardEntry inB = entryFor(points.byZone(ZONE_B_KEY, 0, 20), "Split Across Zones");
		LeaderboardEntry overall = entryFor(points.overall(0, 100), "Split Across Zones");

		assertThat(inA.points()).isEqualTo(2L * perReport);
		assertThat(inB.points()).isEqualTo(perReport);
		assertThat(overall.points()).isEqualTo(3L * perReport);
	}

	@Test
	void paginationReportsTotalsAndMoreFlag() {
		for (int i = 1; i <= 3; i++) {
			report(TestJwts.newUser(), ZONE_A_LAT, ZONE_A_LNG);
		}

		LeaderboardPage first = points.overall(0, 2);

		assertThat(first.entries()).hasSize(2);
		assertThat(first.size()).isEqualTo(2);
		assertThat(first.totalEntries()).isGreaterThanOrEqualTo(3);
		assertThat(first.hasMore()).isTrue();
	}

	@Test
	void unknownZoneIsAnEmptyBoardNotAnError() {
		LeaderboardPage board = points.byZone("no-such-zone", 0, 20);

		assertThat(board.entries()).isEmpty();
		assertThat(board.totalEntries()).isZero();
	}

	private static LeaderboardEntry entryFor(LeaderboardPage board, String name) {
		return board.entries().stream()
				.filter(entry -> name.equals(entry.name()))
				.findFirst()
				.orElseThrow(() -> new AssertionError(name + " missing from " + board.scope()));
	}
}
