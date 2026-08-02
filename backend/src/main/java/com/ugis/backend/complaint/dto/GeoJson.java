package com.ugis.backend.complaint.dto;

import java.util.List;
import java.util.Map;

import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.complaint.ComplaintRepository;

/**
 * Minimal GeoJSON types for the map.
 *
 * MapLibre consumes a FeatureCollection natively, including its clustering and
 * heatmap layers, so serving this shape avoids a translation step in the
 * browser on every load.
 *
 * @see <a href="https://datatracker.ietf.org/doc/html/rfc7946">RFC 7946</a>
 */
public final class GeoJson {

	private GeoJson() {
	}

	public record FeatureCollection(String type, List<Feature> features) {

		public static FeatureCollection of(List<Complaint> complaints) {
			return new FeatureCollection(
					"FeatureCollection",
					complaints.stream().map(Feature::from).toList());
		}

		public static FeatureCollection ofHotspots(List<ComplaintRepository.HotspotRow> rows) {
			List<Feature> features = new java.util.ArrayList<>(rows.size());
			for (int i = 0; i < rows.size(); i++) {
				features.add(Feature.fromHotspot(i, rows.get(i)));
			}
			return new FeatureCollection("FeatureCollection", features);
		}
	}

	public record Feature(String type, Geometry geometry, Map<String, Object> properties) {

		static Feature from(Complaint c) {
			// Coordinates are [longitude, latitude] in GeoJSON — the opposite
			// order to how they are usually spoken.
			Geometry geometry = new Geometry(
					"Point",
					List.of(c.getLocation().getX(), c.getLocation().getY()));

			// HashMap, not Map.of: thumbnailUrl and addressText are nullable and
			// Map.of rejects nulls.
			Map<String, Object> properties = new java.util.HashMap<>();
			properties.put("trackingId", c.getTrackingId());
			properties.put("issueType", c.getIssueType().name());
			properties.put("status", c.getStatus().name());
			properties.put("addressText", c.getAddressText());
			properties.put("createdAt", c.getCreatedAt().toString());
			properties.put(
					"thumbnailUrl",
					c.getPhotos().isEmpty() ? null : c.getPhotos().get(0).getPhotoUrl());

			return new Feature("Feature", geometry, properties);
		}

		/**
		 * 2.4.3 — a hotspot as a point at the centre of its enclosing circle.
		 *
		 * <p>Point rather than the buffered polygon on purpose: a real hotspot is
		 * tens of metres across, which is well under a pixel at city zoom, so a
		 * true-to-scale ring would be invisible exactly when someone is looking
		 * for it. The map draws a legible ring instead and {@code radiusMeters}
		 * carries the real extent for anyone who wants the number.
		 */
		static Feature fromHotspot(int index, ComplaintRepository.HotspotRow row) {
			Geometry geometry = new Geometry("Point", List.of(row.getLng(), row.getLat()));

			Map<String, Object> properties = new java.util.HashMap<>();
			// Rank, not a database key: DBSCAN's cluster index is assigned per
			// query run and means nothing between calls.
			properties.put("hotspotId", "H" + (index + 1));
			properties.put("rank", index + 1);
			properties.put("reportCount", row.getReportCount());
			properties.put("openCount", row.getOpenCount());
			properties.put("dominantIssue", row.getDominantIssue());
			properties.put("radiusMeters", Math.round(row.getRadiusMeters()));
			properties.put("latestAt", row.getLatestAt().toString());

			return new Feature("Feature", geometry, properties);
		}
	}

	public record Geometry(String type, List<Double> coordinates) {
	}
}
