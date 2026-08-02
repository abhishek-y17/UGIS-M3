package com.ugis.backend.ward;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A Greater Bengaluru Authority ward (roadmap 2.3).
 *
 * <p>Boundaries are loaded from the published GeoJSON by
 * {@code scripts/load-wards.mjs}, not by the application — they change on an
 * electoral timetable, not a deployment one.
 *
 * <p>Only the identifying columns are mapped. The population and officer-contact
 * columns exist in the table but nothing in the application reads them yet, and
 * mapping fields no code uses invites them to drift out of step with the
 * migration.
 */
@Entity
@Table(name = "wards")
@Getter
@NoArgsConstructor
public class Ward {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "source_id", nullable = false, unique = true, updatable = false)
	private String sourceId;

	/**
	 * The published ward number — <strong>not</strong> unique on its own.
	 *
	 * <p>Numbering restarts within each corporation, so ward "2" is Aerocity in
	 * North and Kadirenahalli in South. Only {@code (corporationId, wardId)}
	 * identifies a ward; anything keyed on this alone routes to the wrong
	 * corporation without failing.
	 */
	@Column(name = "ward_id", nullable = false)
	private String wardId;

	@Column(name = "ward_name", nullable = false)
	private String wardName;

	@Column(name = "ward_name_kn")
	private String wardNameKn;

	@Column(nullable = false)
	private String corporation;

	@Column(name = "corporation_id", nullable = false)
	private String corporationId;

	private String zone;

	@Column(name = "zone_name")
	private String zoneName;
}
