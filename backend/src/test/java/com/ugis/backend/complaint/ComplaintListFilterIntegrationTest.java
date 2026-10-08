package com.ugis.backend.complaint;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.ComplaintSummary;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.support.AbstractIntegrationTest;
import com.ugis.backend.support.TestJwts;
import com.ugis.backend.ward.WardRepository;

/**
 * Roadmap 2.3.5 — the last hole in Phase 2: filtering the complaints list by
 * ward or zone. The {@code ward_id} FK and its index already existed; this is
 * the repository query and controller parameter that were missing.
 *
 * <p>Runs against the real database. Every test inherits
 * {@link AbstractIntegrationTest}'s transaction, rolled back the moment it
 * returns. Coordinates are the same real ward-interior points
 * {@code LeaderboardQueryIntegrationTest} uses, so zone attribution is
 * exercised against the same {@code ST_Contains} routing production uses.
 *
 * <p>{@link #pageable()} deliberately matches {@code ComplaintController}'s
 * own {@code PageRequest.of(page, size, Sort.by(DESC, "createdAt"))} rather
 * than an unsorted one — a first version of these tests called
 * {@code PageRequest.of(0, 20)} directly and passed while the real endpoint
 * threw a 500. The zone-filter query is native SQL, so Spring Data appends a
 * {@code Sort}'s JPA *property* name verbatim rather than translating it to
 * the column name the way it does for derived/JPQL queries — {@code
 * createdAt} isn't a column, {@code created_at} is. Only a sorted
 * {@code Pageable}, the one real callers actually send, exercises that path.
 */
class ComplaintListFilterIntegrationTest extends AbstractIntegrationTest {

	/** Interior points of wards in two genuinely different zones. */
	private static final double ZONE_A_LAT = 12.947264;
	private static final double ZONE_A_LNG = 77.636419;
	private static final String ZONE_A_KEY = "1-Zone1";

	private static final double ZONE_B_LAT = 12.945886;
	private static final double ZONE_B_LNG = 77.583515;
	private static final String ZONE_B_KEY = "1-Zone2";

	@Autowired
	private ComplaintService complaintService;

	@Autowired
	private WardRepository wards;

	private static CreateComplaintRequest request(double lat, double lng, String description) {
		return new CreateComplaintRequest(
				description, IssueType.POTHOLE, lat, lng, "Test address", null);
	}

	private static Pageable pageable() {
		return PageRequest.of(0, 20, Sort.by(Sort.Direction.DESC, "createdAt"));
	}

	@Test
	void wardFilterReturnsOnlyThatWardsReports() {
		ComplaintResponse inWardA = complaintService.create(
				request(ZONE_A_LAT, ZONE_A_LNG, "A description long enough for the ten character minimum."),
				testPhoto(), TestJwts.newUser());
		complaintService.create(
				request(ZONE_B_LAT, ZONE_B_LNG, "A different report in an entirely different ward."),
				testPhoto(), TestJwts.newUser());

		UUID wardAId = wards.findIdContaining(ZONE_A_LNG, ZONE_A_LAT)
				.orElseThrow(() -> new IllegalStateException("Test fixture assumes this point resolves to a ward"));

		Page<ComplaintSummary> page = complaintService.list(null, wardAId, null, pageable());

		assertThat(page.getContent()).extracting(c -> c.trackingId())
				.contains(inWardA.trackingId());
		assertThat(page.getContent()).allSatisfy(c ->
				assertThat(c.latitude()).isCloseTo(ZONE_A_LAT, org.assertj.core.data.Offset.offset(0.01)));
	}

	@Test
	void zoneFilterReturnsOnlyThatZonesReports() {
		ComplaintResponse inZoneA = complaintService.create(
				request(ZONE_A_LAT, ZONE_A_LNG, "A report filed inside zone A for this test."),
				testPhoto(), TestJwts.newUser());
		ComplaintResponse inZoneB = complaintService.create(
				request(ZONE_B_LAT, ZONE_B_LNG, "A report filed inside zone B for this test."),
				testPhoto(), TestJwts.newUser());

		Page<ComplaintSummary> zoneAPage = complaintService.list(null, null, ZONE_A_KEY, pageable());
		Page<ComplaintSummary> zoneBPage = complaintService.list(null, null, ZONE_B_KEY, pageable());

		assertThat(zoneAPage.getContent()).extracting(c -> c.trackingId())
				.contains(inZoneA.trackingId())
				.doesNotContain(inZoneB.trackingId());
		assertThat(zoneBPage.getContent()).extracting(c -> c.trackingId())
				.contains(inZoneB.trackingId())
				.doesNotContain(inZoneA.trackingId());
	}

	@Test
	void wardIdWinsWhenBothWardAndZoneAreSupplied() {
		ComplaintResponse inWardA = complaintService.create(
				request(ZONE_A_LAT, ZONE_A_LNG, "Disambiguation test report for the ward-wins rule."),
				testPhoto(), TestJwts.newUser());

		UUID wardAId = wards.findIdContaining(ZONE_A_LNG, ZONE_A_LAT)
				.orElseThrow(() -> new IllegalStateException("Test fixture assumes this point resolves to a ward"));

		// Ward A and zone B together — ward wins, so zone B's (irrelevant) key
		// must not suppress zone A's report.
		Page<ComplaintSummary> page = complaintService.list(null, wardAId, ZONE_B_KEY, pageable());

		assertThat(page.getContent()).extracting(c -> c.trackingId())
				.contains(inWardA.trackingId());
	}

	@Test
	void unknownZoneKeyIsAnEmptyPageNotAnError() {
		Page<ComplaintSummary> page = complaintService.list(null, null, "no-such-zone", pageable());

		assertThat(page.getContent()).isEmpty();
		assertThat(page.getTotalElements()).isZero();
	}

	@Test
	void unknownWardIdIsAnEmptyPageNotAnError() {
		Page<ComplaintSummary> page =
				complaintService.list(null, UUID.randomUUID(), null, pageable());

		assertThat(page.getContent()).isEmpty();
		assertThat(page.getTotalElements()).isZero();
	}
}
