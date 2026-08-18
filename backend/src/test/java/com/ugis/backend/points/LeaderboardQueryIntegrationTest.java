package com.ugis.backend.points;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import com.ugis.backend.complaint.ComplaintService;
import com.ugis.backend.complaint.IssueType;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.points.dto.LeaderboardEntry;
import com.ugis.backend.points.dto.LeaderboardPage;

/**
 * Roadmap 6.4 — that the standings SQL ranks, tiers and attributes correctly.
 *
 * <p>Every test is {@code @Transactional} and therefore rolled back. That is the
 * only honest way to exercise a leaderboard in a project that refuses seeded
 * data: the rows exist for the length of an assertion and never reach a board
 * anyone can see.
 *
 * <p>Coordinates are real ward interior points, taken from the loaded boundary
 * set, so ward and zone attribution is exercised against the same
 * {@code ST_Contains} routing production uses rather than a stubbed ward id.
 */
@SpringBootTest
class LeaderboardQueryIntegrationTest {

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

	private void report(String phone, String name, double lat, double lng) {
		complaints.create(new CreateComplaintRequest(
				"A description long enough to satisfy the minimum length rule.",
				IssueType.POTHOLE, lat, lng, "Test address", name, phone));
	}

	@Test
	@Transactional
	void ranksByTotalPointsAndComputesTier() {
		report("+919000001001", "Three Reports", ZONE_A_LAT, ZONE_A_LNG);
		report("+919000001001", "Three Reports", ZONE_A_LAT, ZONE_A_LNG);
		report("+919000001001", "Three Reports", ZONE_A_LAT, ZONE_A_LNG);
		report("+919000001002", "One Report", ZONE_A_LAT, ZONE_A_LNG);

		LeaderboardPage board = points.overall(0, 20);

		assertThat(board.scope()).isEqualTo("OVERALL");
		assertThat(board.entries()).hasSizeGreaterThanOrEqualTo(2);

		LeaderboardEntry top = board.entries().get(0);
		assertThat(top.name()).isEqualTo("Three Reports");
		assertThat(top.points()).isEqualTo(3L * PointsAction.REPORT_SUBMITTED.points());
		assertThat(top.rank()).isEqualTo(1);
		// 30 points sits in the first band, which is the honest state of a
		// leaderboard whose only live action is worth 10.
		assertThat(top.tier()).isEqualTo(Tier.ROOKIE);

		LeaderboardEntry second = board.entries().get(1);
		assertThat(second.points()).isEqualTo(PointsAction.REPORT_SUBMITTED.points());
		assertThat(second.rank()).isEqualTo(2);
	}

	@Test
	@Transactional
	void tiedScoresShareARank() {
		report("+919000002001", "Tied One", ZONE_A_LAT, ZONE_A_LNG);
		report("+919000002002", "Tied Two", ZONE_A_LAT, ZONE_A_LNG);

		LeaderboardPage board = points.overall(0, 20);

		// RANK(), not ROW_NUMBER(): two citizens on the same score are joint, and
		// numbering them 1 and 2 would invent a difference the data lacks.
		assertThat(board.entries().get(0).rank()).isEqualTo(1);
		assertThat(board.entries().get(1).rank()).isEqualTo(1);
	}

	/**
	 * The attribution rule that matters: a citizen active in two zones scores
	 * separately on each board, and the sum only on the overall board.
	 */
	@Test
	@Transactional
	void zoneBoardCountsOnlyPointsEarnedInThatZone() {
		report("+919000003001", "Split Across Zones", ZONE_A_LAT, ZONE_A_LNG);
		report("+919000003001", "Split Across Zones", ZONE_A_LAT, ZONE_A_LNG);
		report("+919000003001", "Split Across Zones", ZONE_B_LAT, ZONE_B_LNG);

		int perReport = PointsAction.REPORT_SUBMITTED.points();

		LeaderboardEntry inA = entryFor(points.byZone(ZONE_A_KEY, 0, 20), "Split Across Zones");
		LeaderboardEntry inB = entryFor(points.byZone(ZONE_B_KEY, 0, 20), "Split Across Zones");
		LeaderboardEntry overall = entryFor(points.overall(0, 20), "Split Across Zones");

		assertThat(inA.points()).isEqualTo(2L * perReport);
		assertThat(inB.points()).isEqualTo(perReport);
		assertThat(overall.points()).isEqualTo(3L * perReport);
	}

	@Test
	@Transactional
	void paginationReportsTotalsAndMoreFlag() {
		for (int i = 1; i <= 3; i++) {
			report("+91900000400" + i, "Paged " + i, ZONE_A_LAT, ZONE_A_LNG);
		}

		LeaderboardPage first = points.overall(0, 2);

		assertThat(first.entries()).hasSize(2);
		assertThat(first.size()).isEqualTo(2);
		assertThat(first.totalEntries()).isGreaterThanOrEqualTo(3);
		assertThat(first.hasMore()).isTrue();
	}

	@Test
	@Transactional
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
