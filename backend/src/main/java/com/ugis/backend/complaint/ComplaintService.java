package com.ugis.backend.complaint;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.common.NotFoundException;
import com.ugis.backend.points.PointsService;
import com.ugis.backend.storage.PhotoStorage;
import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.ComplaintSummary;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.complaint.dto.GeoJson;
import com.ugis.backend.user.User;
import com.ugis.backend.user.UserRepository;
import com.ugis.backend.ward.WardRepository;

import lombok.extern.slf4j.Slf4j;

@Service
@Slf4j
public class ComplaintService {

	/** 4326 = WGS-84, the lat/lng system GPS and web maps use. */
	private static final int SRID_WGS84 = 4326;

	private final ComplaintRepository complaints;
	private final UserRepository users;
	private final WardRepository wards;
	private final TrackingIdGenerator trackingIds;
	private final PhotoStorage photoStorage;
	private final PointsService points;
	private final GeometryFactory geometryFactory =
			new GeometryFactory(new PrecisionModel(), SRID_WGS84);

	public ComplaintService(ComplaintRepository complaints, UserRepository users,
			WardRepository wards, TrackingIdGenerator trackingIds, PhotoStorage photoStorage,
			PointsService points) {
		this.complaints = complaints;
		this.users = users;
		this.wards = wards;
		this.trackingIds = trackingIds;
		this.photoStorage = photoStorage;
		this.points = points;
	}

	/**
	 * Attaches a photo to an existing report. The file is stored first; only a
	 * successful write results in a row, so the table never points at a missing
	 * image.
	 */
	@Transactional
	public ComplaintResponse attachPhoto(String trackingId, MultipartFile file) {
		Complaint complaint = complaints.findByTrackingId(trackingId.trim().toUpperCase())
				.orElseThrow(() -> new NotFoundException(
						"No report found with tracking ID " + trackingId));

		String url = photoStorage.store(file);
		complaint.addPhoto(new ComplaintPhoto(url));
		return ComplaintResponse.from(complaints.save(complaint));
	}

	@Transactional
	public ComplaintResponse create(CreateComplaintRequest request) {
		Complaint complaint = new Complaint();
		complaint.setTrackingId(uniqueTrackingId());
		complaint.setDescription(request.description().trim());
		complaint.setIssueType(request.issueType() == null ? IssueType.OTHER : request.issueType());
		complaint.setLocation(point(request.longitude(), request.latitude()));
		complaint.setAddressText(blankToNull(request.addressText()));
		complaint.setUser(resolveReporter(request));
		assignWard(complaint, request.longitude(), request.latitude());

		Complaint saved = complaints.save(complaint);

		/*
		 * 6.3 — the award rides on this transaction, not a separate one.
		 *
		 * Called inside the same @Transactional as the save above, so the report
		 * and its points commit together or roll back together. There is no
		 * ordering here that can leave a report with no award or an award with
		 * no report — which is the only property that makes a ledger derived
		 * from events trustworthy.
		 *
		 * Anonymous reports award nothing: with no phone number there is no user
		 * to credit. That is a real limitation of the current model, not a bug
		 * in this line — see PointsService.
		 */
		points.awardReportSubmitted(
				saved.getUser() == null ? null : saved.getUser().getId(),
				saved.getId());

		return ComplaintResponse.from(saved);
	}

	/**
	 * 2.3.4 — tag the report with the ward containing it.
	 *
	 * <p>Never fails the submission. A point outside every ward is a legitimate
	 * outcome — the GBA area has edges, and someone standing just beyond one
	 * still deserves to have their report accepted — so it is recorded as
	 * OUTSIDE rather than rejected. A lookup that errors (boundaries not loaded,
	 * for instance) leaves the report PENDING so it can be resolved later,
	 * because losing a citizen's report over a routing detail is the worse
	 * failure by a wide margin.
	 */
	private void assignWard(Complaint complaint, double longitude, double latitude) {
		try {
			wards.findIdContaining(longitude, latitude).ifPresentOrElse(
					wardId -> {
						complaint.setWardId(wardId);
						complaint.setWardMatch(WardMatch.MATCHED);
					},
					() -> complaint.setWardMatch(WardMatch.OUTSIDE));
		} catch (RuntimeException ex) {
			log.warn("Ward lookup failed for {},{} — leaving PENDING", latitude, longitude, ex);
			complaint.setWardMatch(WardMatch.PENDING);
		}
	}

	@Transactional(readOnly = true)
	public ComplaintResponse findByTrackingId(String trackingId) {
		return complaints.findByTrackingId(trackingId.trim().toUpperCase())
				.map(ComplaintResponse::from)
				.orElseThrow(() -> new NotFoundException(
						"No report found with tracking ID " + trackingId));
	}

	@Transactional(readOnly = true)
	public Page<ComplaintSummary> list(ComplaintStatus status, Pageable pageable) {
		Page<Complaint> page = (status == null)
				? complaints.findAllBy(pageable)
				: complaints.findAllByStatus(status, pageable);
		return page.map(ComplaintSummary::from);
	}

	@Transactional(readOnly = true)
	public long count() {
		return complaints.count();
	}

	/**
	 * Map data as GeoJSON. Optionally restricted to a viewport, which lets the
	 * GIST index do the filtering rather than shipping every row to the client.
	 *
	 * <p>The result is capped so a wide zoom-out can't try to serialise the
	 * whole table into one response.
	 */
	@Transactional(readOnly = true)
	public GeoJson.FeatureCollection mapFeatures(BoundingBox bounds, int limit) {
		Pageable cap = PageRequest.of(0, limit);
		List<Complaint> found = (bounds == null)
				? complaints.findBy(cap)
				: complaints.findWithinBounds(
						bounds.minLng(), bounds.minLat(),
						bounds.maxLng(), bounds.maxLat(), cap);
		return GeoJson.FeatureCollection.of(found);
	}

	/**
	 * 2.4.2/2.4.3 — hotspots as GeoJSON, ready for the map.
	 *
	 * <p>Deliberately not restricted to a viewport. DBSCAN is sensitive to which
	 * points it can see, so clustering only what is on screen would make a
	 * hotspot appear, split, or vanish as the user pans — the same reports would
	 * yield different answers depending on where the window happened to fall.
	 * Hotspots are a property of the data, so they are computed over all of it.
	 */
	@Transactional(readOnly = true)
	public GeoJson.FeatureCollection hotspots(double epsMeters, int minPoints, int limit) {
		return GeoJson.FeatureCollection.ofHotspots(
				complaints.findHotspots(epsMeters, minPoints, limit));
	}

	/** 2.4.1 — reports within a radius of a point, nearest first. */
	@Transactional(readOnly = true)
	public GeoJson.FeatureCollection nearby(
			double lng, double lat, double radiusMeters, int limit) {
		return GeoJson.FeatureCollection.of(
				complaints.findNear(lng, lat, radiusMeters, PageRequest.of(0, limit)));
	}

	@Transactional(readOnly = true)
	public Map<String, Long> statusCounts() {
		Map<String, Long> counts = new LinkedHashMap<>();
		counts.put("total", complaints.count());
		for (ComplaintStatus status : ComplaintStatus.values()) {
			counts.put(status.name(), complaints.countByStatus(status));
		}
		return counts;
	}

	/** A map viewport, in WGS-84 degrees. */
	public record BoundingBox(double minLng, double minLat, double maxLng, double maxLat) {
	}

	/**
	 * Reports are anonymous unless a phone number is supplied. Repeat reporters
	 * are matched on phone so their history links up once auth arrives.
	 */
	private User resolveReporter(CreateComplaintRequest request) {
		String phone = blankToNull(request.reporterPhone());
		if (phone == null) {
			return null;
		}
		String name = blankToNull(request.reporterName());
		return users.findByPhone(phone)
				.orElseGet(() -> users.save(new User(name == null ? "Anonymous" : name, phone)));
	}

	private String uniqueTrackingId() {
		for (int attempt = 0; attempt < 5; attempt++) {
			String candidate = trackingIds.generate();
			if (!complaints.existsByTrackingId(candidate)) {
				return candidate;
			}
		}
		throw new IllegalStateException("Could not generate a unique tracking ID");
	}

	private Point point(double longitude, double latitude) {
		// JTS takes (x, y) — longitude first, then latitude.
		Point p = geometryFactory.createPoint(new Coordinate(longitude, latitude));
		p.setSRID(SRID_WGS84);
		return p;
	}

	private static String blankToNull(String value) {
		return (value == null || value.isBlank()) ? null : value.trim();
	}
}
