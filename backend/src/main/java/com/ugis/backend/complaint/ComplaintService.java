package com.ugis.backend.complaint;

import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.ugis.backend.common.NotFoundException;
import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.ComplaintSummary;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.user.User;
import com.ugis.backend.user.UserRepository;

@Service
public class ComplaintService {

	/** 4326 = WGS-84, the lat/lng system GPS and web maps use. */
	private static final int SRID_WGS84 = 4326;

	private final ComplaintRepository complaints;
	private final UserRepository users;
	private final TrackingIdGenerator trackingIds;
	private final GeometryFactory geometryFactory =
			new GeometryFactory(new PrecisionModel(), SRID_WGS84);

	public ComplaintService(ComplaintRepository complaints, UserRepository users,
			TrackingIdGenerator trackingIds) {
		this.complaints = complaints;
		this.users = users;
		this.trackingIds = trackingIds;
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

		return ComplaintResponse.from(complaints.save(complaint));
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
