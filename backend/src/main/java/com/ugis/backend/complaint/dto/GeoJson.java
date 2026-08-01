package com.ugis.backend.complaint.dto;

import java.util.List;
import java.util.Map;

import com.ugis.backend.complaint.Complaint;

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
	}

	public record Geometry(String type, List<Double> coordinates) {
	}
}
