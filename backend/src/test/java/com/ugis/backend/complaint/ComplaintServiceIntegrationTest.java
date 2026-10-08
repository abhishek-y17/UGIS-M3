package com.ugis.backend.complaint;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.common.ForbiddenException;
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

	private static MultipartFile fakeReportPhoto() {
		return new MockMultipartFile("file", "report.jpg", "image/jpeg", new byte[] { 1, 2, 3 });
	}

	@Test
	void typedLandmarkWinsOverEverything() {
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "Opposite Trinity Metro station", "Some other street"),
				fakeReportPhoto(), TestJwts.newUser());

		assertThat(created.addressText()).isEqualTo("Opposite Trinity Metro station");
	}

	@Test
	void geocodedAddressFillsInWhenLandmarkIsBlank() {
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, null, "MG Road, Ashok Nagar, Bengaluru"),
				fakeReportPhoto(), TestJwts.newUser());

		assertThat(created.addressText()).isEqualTo("MG Road, Ashok Nagar, Bengaluru");
	}

	@Test
	void geocodedAddressFillsInWhenLandmarkIsWhitespaceOnly() {
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "   ", "MG Road, Ashok Nagar, Bengaluru"),
				fakeReportPhoto(), TestJwts.newUser());

		assertThat(created.addressText()).isEqualTo("MG Road, Ashok Nagar, Bengaluru");
	}

	@Test
	void wardZoneLabelFillsInWhenNeitherLandmarkNorGeocodeIsSupplied() {
		Ward ward = wards.findIdContaining(MG_ROAD_LNG, MG_ROAD_LAT)
				.flatMap(wards::findById)
				.orElseThrow(() -> new IllegalStateException(
						"Test fixture assumes MG Road resolves to a real ward"));

		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, null, null), fakeReportPhoto(), TestJwts.newUser());

		assertThat(created.addressText())
				.isEqualTo("Ward %s — %s, %s".formatted(ward.getWardId(), ward.getWardName(), ward.getZoneName()));
	}

	@Test
	void addressStaysNullWhenNothingResolvedAtAll() {
		// Sanity check the fixture point really is outside every ward before
		// trusting the assertion below.
		assertThat(wards.findIdContaining(OUTSIDE_LNG, OUTSIDE_LAT)).isEmpty();

		ComplaintResponse created = complaintService.create(
				request(OUTSIDE_LAT, OUTSIDE_LNG, null, null), fakeReportPhoto(), TestJwts.newUser());

		assertThat(created.addressText()).isNull();
	}

	@Test
	void createRejectsAReportWithNoPhoto() {
		assertThatThrownBy(() -> complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "Test address", null), null, TestJwts.newUser()))
				.isInstanceOf(com.ugis.backend.common.BadRequestException.class)
				.hasMessageContaining("photo is required");
	}

	@Test
	void createStoresTheSubmittedPhoto() {
		when(photoStorage.store(any())).thenReturn("/uploads/test/on-create.jpg");

		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "Test address", null),
				fakeReportPhoto(), TestJwts.newUser());

		assertThat(created.photoUrls()).containsExactly("/uploads/test/on-create.jpg");
	}

	@Test
	void ownerCanAttachAFurtherPhotoToTheirReport() {
		when(photoStorage.store(any()))
				.thenReturn("/uploads/test/on-create.jpg", "/uploads/test/added.jpg");
		Jwt owner = TestJwts.newUser();
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "Test address", null),
				fakeReportPhoto(), owner);

		ComplaintResponse updated = complaintService.attachPhoto(
				created.trackingId(),
				fakeReportPhoto(),
				owner);

		assertThat(updated.photoUrls())
				.containsExactlyInAnyOrder("/uploads/test/on-create.jpg", "/uploads/test/added.jpg");
	}

	@Test
	void anotherUserCannotAttachPhotoToSomeoneElsesReport() {
		Jwt owner = TestJwts.newUser();
		ComplaintResponse created = complaintService.create(
				request(MG_ROAD_LAT, MG_ROAD_LNG, "Test address", null),
				fakeReportPhoto(), owner);

		assertThatThrownBy(() -> complaintService.attachPhoto(
				created.trackingId(),
				fakeReportPhoto(),
				TestJwts.newUser()))
				.isInstanceOf(ForbiddenException.class)
				.hasMessageContaining("Only the report owner");
	}
}
