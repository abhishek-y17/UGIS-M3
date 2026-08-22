package com.ugis.backend.complaint;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.support.AbstractIntegrationTest;
import com.ugis.backend.support.TestJwts;
import com.ugis.backend.ward.Ward;
import com.ugis.backend.ward.WardRepository;

/**
 * Roadmap 1.4.5 — a resolved location must never produce an empty address.
 *
 * <p>Runs against the real database. Every test inherits
 * {@link AbstractIntegrationTest}'s transaction, rolled back the moment it
 * returns — same discipline as the points/cleanup suites. No test touches a
 * real report; every complaint here is created fresh and discarded by the
 * rollback.
 */
class ComplaintServiceIntegrationTest extends AbstractIntegrationTest {

	/** Inside a real GBA ward, so the report routes rather than landing OUTSIDE. */
	private static final double MG_ROAD_LAT = 12.9756;
	private static final double MG_ROAD_LNG = 77.6068;

	/**
	 * Well outside Bengaluru but still inside the DB's broad lat/lng CHECK
	 * constraint (11-15, 74-79) — a corner of Karnataka with no ward coverage.
	 */
	private static final double OUTSIDE_LAT = 11.02;
	private static final double OUTSIDE_LNG = 74.02;

	@Autowired
	private ComplaintService complaintService;

	@Autowired
	private WardRepository wards;

	private static CreateComplaintRequest request(
			double lat, double lng, String addressText, String geocodedAddress) {
		return new CreateComplaintRequest(
				"A description long enough to satisfy the ten character minimum.",
				IssueType.POTHOLE,
				lat,
				lng,
				addressText,
				geocodedAddress);
	}

	@Test
	void typedLandmarkWinsOverEverything() {
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "Opposite Trinity Metro station", "Some other street"),
				TestJwts.newUser());

		assertThat(created.addressText()).isEqualTo("Opposite Trinity Metro station");
	}

	@Test
	void geocodedAddressFillsInWhenLandmarkIsBlank() {
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, null, "MG Road, Ashok Nagar, Bengaluru"),
				TestJwts.newUser());

		assertThat(created.addressText()).isEqualTo("MG Road, Ashok Nagar, Bengaluru");
	}

	@Test
	void geocodedAddressFillsInWhenLandmarkIsWhitespaceOnly() {
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "   ", "MG Road, Ashok Nagar, Bengaluru"),
				TestJwts.newUser());

		assertThat(created.addressText()).isEqualTo("MG Road, Ashok Nagar, Bengaluru");
	}

	@Test
	void wardZoneLabelFillsInWhenNeitherLandmarkNorGeocodeIsSupplied() {
		Ward ward = wards.findIdContaining(MG_ROAD_LNG, MG_ROAD_LAT)
				.flatMap(wards::findById)
				.orElseThrow(() -> new IllegalStateException(
						"Test fixture assumes MG Road resolves to a real ward"));

		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, null, null), TestJwts.newUser());

		assertThat(created.addressText())
				.isEqualTo("Ward %s — %s, %s".formatted(ward.getWardId(), ward.getWardName(), ward.getZoneName()));
	}

	@Test
	void addressStaysNullWhenNothingResolvedAtAll() {
		// Sanity check the fixture point really is outside every ward before
		// trusting the assertion below.
		assertThat(wards.findIdContaining(OUTSIDE_LNG, OUTSIDE_LAT)).isEmpty();

		ComplaintResponse created = complaintService.create(
				request(OUTSIDE_LAT, OUTSIDE_LNG, null, null), TestJwts.newUser());

		assertThat(created.addressText()).isNull();
	}
}
