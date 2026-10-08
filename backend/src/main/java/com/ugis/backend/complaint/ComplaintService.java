package com.ugis.backend.complaint;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.ugis.backend.common.BadRequestException;
import com.ugis.backend.common.ForbiddenException;
import com.ugis.backend.common.NotFoundException;
import com.ugis.backend.complaint.dto.ComplaintStats;
import com.ugis.backend.points.PointsService;
import com.ugis.backend.storage.PhotoStorage;
import com.ugis.backend.complaint.dto.ComplaintResponse;
import com.ugis.backend.complaint.dto.ComplaintSummary;
import com.ugis.backend.complaint.dto.CreateComplaintRequest;
import com.ugis.backend.complaint.dto.GeoJson;
import com.ugis.backend.user.AccountService;
import com.ugis.backend.user.User;
import com.ugis.backend.user.UserRole;
import com.ugis.backend.ward.Ward;
import com.ugis.backend.ward.WardRepository;

import lombok.extern.slf4j.Slf4j;

@Service
@Slf4j
public class ComplaintService {

	/** 4326 = WGS-84, the lat/lng system GPS and web maps use. */
	private static final int SRID_WGS84 = 4326;

	private final ComplaintRepository complaints;
	private final AccountService accounts;
	private final WardRepository wards;
	private final TrackingIdGenerator trackingIds;
	private final PhotoStorage photoStorage;
	private final PointsService points;
	private final GeometryFactory geometryFactory =
			new GeometryFactory(new PrecisionModel(), SRID_WGS84);

	public ComplaintService(ComplaintRepository complaints, AccountService accounts,
			WardRepository wards, TrackingIdGenerator trackingIds, PhotoStorage photoStorage,
			PointsService points) {
		this.complaints = complaints;
		this.accounts = accounts;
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
	public ComplaintResponse attachPhoto(String trackingId, MultipartFile file, Jwt jwt) {
		Complaint complaint = complaints.findByTrackingId(trackingId.trim().toUpperCase())
				.orElseThrow(() -> new NotFoundException(
						"No report found with tracking ID " + trackingId));
		User caller = accounts.findOrCreate(jwt);
		if (complaint.getUser() == null || !complaint.getUser().getId().equals(caller.getId())) {
			throw new ForbiddenException("Only the report owner can add photos to this report");
		}

		String url = photoStorage.store(file);
		complaint.addPhoto(new ComplaintPhoto(url));
		Complaint saved = complaints.save(complaint);
		return ComplaintResponse.from(saved, wardZoneLabel(saved.getWardId()));
	}

	/**
	 * @param jwt the caller's verified identity — submitting is authenticated
	 *            only (Phase 7), so this is always present and always resolves
	 *            to a real account; see {@link AccountService}
	 */
	@Transactional
	public ComplaintResponse create(CreateComplaintRequest request, MultipartFile photo, Jwt jwt) {
		if (photo == null || photo.isEmpty()) {
			// A report without a photo is not a report — see
			// V12__complaints_require_photo.sql. Rejected here so the caller gets
			// a readable 400 rather than a deferred constraint error at commit.
			throw new BadRequestException("A photo is required to submit a report");
		}

		User reporter = accounts.findOrCreate(jwt);
		if (reporter.getRole() == UserRole.ADMIN) {
			// Admin verifies cleanups (see AdminCleanupController); reporting too
			// would let the same account both do the work and judge it. Enforced
			// here so a valid admin token can't submit regardless of the client.
			throw new ForbiddenException("Admin accounts cannot submit reports");
		}

		// Store the image first: a failed write throws before any row is
		// written, and the photo row never points at a missing file.
		String photoUrl = photoStorage.store(photo);

		Complaint complaint = new Complaint();
		complaint.setTrackingId(uniqueTrackingId());
		complaint.setDescription(request.description().trim());
		complaint.setIssueType(request.issueType() == null ? IssueType.OTHER : request.issueType());
		complaint.setLocation(point(request.longitude(), request.latitude()));
		complaint.setUser(reporter);
		complaint.addPhoto(new ComplaintPhoto(photoUrl));
		assignWard(complaint, request.longitude(), request.latitude());
		// Needs wardId, so this runs after assignWard — the ward fallback below
		// reads it straight off the entity.
		complaint.setAddressText(resolveAddressText(request, complaint));

		Complaint saved = complaints.save(complaint);

		/*
		 * 6.3 — the award rides on this transaction, not a separate one.
		 *
		 * Called inside the same @Transactional as the save above, so the report
		 * and its points commit together or roll back together. There is no
		 * ordering here that can leave a report with no award or an award with
		 * no report — which is the only property that makes a ledger derived
		 * from events trustworthy.
		 */
		points.awardReportSubmitted(saved.getUser().getId(), saved.getId());

		return ComplaintResponse.from(saved, wardZoneLabel(saved.getWardId()));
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

	/**
	 * 1.4.5 — a resolved location must never produce an empty address.
	 *
	 * <p>The reporter's typed landmark always wins. When it's blank, falls back
	 * to the street name the picker already reverse-geocoded (sent along as
	 * {@code geocodedAddress} — see that field's javadoc for why this doesn't
	 * make its own Nominatim call), and when that's unavailable too, to the
	 * ward/zone label for wherever the point routed. The ward fallback needs no
	 * network call and cannot race: {@code assignWard} has already run by the
	 * time this is called, so {@code complaint.getWardId()} is final.
	 *
	 * <p>Only genuinely returns null when nothing resolved at all — a point
	 * outside every ward with no geocoded name, same as today.
	 */
	private String resolveAddressText(CreateComplaintRequest request, Complaint complaint) {
		String typed = blankToNull(request.addressText());
		if (typed != null) {
			return typed;
		}

		String geocoded = blankToNull(request.geocodedAddress());
		if (geocoded != null) {
			return geocoded;
		}

		return wardZoneLabel(complaint.getWardId());
	}

	private String wardZoneLabel(UUID wardId) {
		if (wardId == null) {
			return null;
		}
		return wards.findById(wardId)
				.map(w -> "Ward %s — %s, %s".formatted(w.getWardId(), w.getWardName(), w.getZoneName()))
				.orElse(null);
	}

	@Transactional(readOnly = true)
	public ComplaintResponse findByTrackingId(String trackingId) {
		Complaint complaint = complaints.findByTrackingId(trackingId.trim().toUpperCase())
				.orElseThrow(() -> new NotFoundException(
						"No report found with tracking ID " + trackingId));
		return ComplaintResponse.from(complaint, wardZoneLabel(complaint.getWardId()));
	}

	/**
	 * 2.3.5 — the list endpoint, optionally scoped to a ward or a zone.
	 *
	 * <p>{@code wardId} wins if both are supplied, matching
	 * {@code LeaderboardController}'s own tie-break for the same pair of
	 * parameters. Either one takes priority over {@code status}: this is a
	 * "what's happening in this area" view first, not a combinable filter
	 * matrix — an unknown ward or zone key simply matches nothing, the same
	 * honest-empty-result handling as the leaderboard's unknown-zone case,
	 * not an error.
	 */
	@Transactional(readOnly = true)
	public Page<ComplaintSummary> list(
			ComplaintStatus status, UUID wardId, String zoneKey, Pageable pageable) {
		Page<Complaint> page;
		if (wardId != null) {
			page = complaints.findAllByWardId(wardId, pageable);
		} else if (zoneKey != null) {
			// Native query, so Spring Data can't translate a Sort's JPA property
			// name ("createdAt") to its column ("created_at") the way it does for
			// derived/JPQL queries above — appending it verbatim breaks the SQL.
			// The native query already carries its own ORDER BY, so page/size is
			// all it needs from here.
			Pageable unsorted = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
			page = complaints.findAllByZoneKey(zoneKey, unsorted);
		} else if (status == null) {
			page = complaints.findAllBy(pageable);
		} else {
			page = complaints.findAllByStatus(status, pageable);
		}
		return summarise(page);
	}

	/**
	 * 7.5 — reports the caller filed themselves, newest first, for the
	 * profile's "my activity" view. Self-scoped by construction: the account
	 * is resolved from the caller's own verified JWT, never a value a client
	 * could pass to look up someone else's reports.
	 */
	@Transactional(readOnly = true)
	public Page<ComplaintSummary> mine(Jwt jwt, Pageable pageable) {
		User caller = accounts.findOrCreate(jwt);
		return summarise(complaints.findAllByUser_Id(caller.getId(), pageable));
	}

	/**
	 * Attaches each row's ward/zone label and thumbnail in one batch lookup
	 * apiece, rather than one query per complaint — the same information
	 * {@link #wardZoneLabel} already computes for a single report, just
	 * amortised across a page.
	 *
	 * <p>Three queries for a page of any size: the page itself, its ward
	 * labels, its thumbnails. The thumbnails used to come from each entity's
	 * lazy {@code photos} collection, which is what made the paginated finders
	 * load the whole table — see {@code ComplaintRepository#findFirstThumbnails}.
	 */
	private Page<ComplaintSummary> summarise(Page<Complaint> page) {
		List<Complaint> rows = page.getContent();
		if (rows.isEmpty()) {
			return page.map(c -> ComplaintSummary.from(c, null, null));
		}

		// Sets, not lists: `contains` on a list made this quadratic in page size.
		Set<UUID> wardIds = new LinkedHashSet<>();
		Set<UUID> complaintIds = new LinkedHashSet<>();
		for (Complaint c : rows) {
			if (c.getWardId() != null) {
				wardIds.add(c.getWardId());
			}
			complaintIds.add(c.getId());
		}

		Map<UUID, String> labels = new LinkedHashMap<>();
		for (Ward w : wards.findAllById(wardIds)) {
			labels.put(w.getId(), "Ward %s — %s, %s".formatted(w.getWardId(), w.getWardName(), w.getZoneName()));
		}

		Map<UUID, String> thumbnails = new LinkedHashMap<>();
		for (ComplaintRepository.ThumbnailRow row : complaints.findFirstThumbnails(complaintIds)) {
			thumbnails.put(row.getComplaintId(), row.getPhotoUrl());
		}

		return page.map(c -> ComplaintSummary.from(
				c, labels.get(c.getWardId()), thumbnails.get(c.getId())));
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
		List<ComplaintRepository.MapFeatureRow> found = (bounds == null)
				? complaints.findMapFeatures(limit)
				: complaints.findMapFeaturesWithinBounds(
						bounds.minLng(), bounds.minLat(),
						bounds.maxLng(), bounds.maxLat(), limit);
		return GeoJson.FeatureCollection.ofRows(found);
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
	public ComplaintStats stats() {
		long total = complaints.count();
		long reported = complaints.countByStatus(ComplaintStatus.REPORTED);
		long inProgress = complaints.countByStatus(ComplaintStatus.IN_PROGRESS);
		long resolved = complaints.countByStatus(ComplaintStatus.RESOLVED);

		List<ComplaintStats.IssueBreakdown> byIssue = complaints.countByIssueType().stream()
				.map(row -> new ComplaintStats.IssueBreakdown(
						IssueType.valueOf(row.getIssueType()),
						row.getTotal(),
						row.getReported() + row.getInProgress(),
						row.getReported(),
						row.getInProgress(),
						row.getResolved()))
				.toList();

		return new ComplaintStats(total, reported, inProgress, resolved, byIssue);
	}

	/** A map viewport, in WGS-84 degrees. */
	public record BoundingBox(double minLng, double minLat, double maxLng, double maxLat) {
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
