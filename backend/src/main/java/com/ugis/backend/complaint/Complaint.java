package com.ugis.backend.complaint;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.locationtech.jts.geom.Point;

import com.ugis.backend.user.User;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Enumerated;
import jakarta.persistence.EnumType;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "complaints")
@Getter
@Setter
@NoArgsConstructor
public class Complaint {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "tracking_id", nullable = false, length = 16, unique = true, updatable = false)
	private String trackingId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "user_id")
	private User user;

	@Column(nullable = false)
	private String description;

	// NAMED_ENUM maps to the Postgres enum type rather than a varchar, so the
	// database keeps enforcing the allowed values.
	@Enumerated(EnumType.STRING)
	@JdbcTypeCode(SqlTypes.NAMED_ENUM)
	@Column(name = "issue_type", nullable = false, columnDefinition = "issue_type")
	private IssueType issueType = IssueType.OTHER;

	@Enumerated(EnumType.STRING)
	@JdbcTypeCode(SqlTypes.NAMED_ENUM)
	@Column(nullable = false, columnDefinition = "complaint_status")
	private ComplaintStatus status = ComplaintStatus.REPORTED;

	/** WGS-84 point (SRID 4326) — the same coordinate system GPS reports. */
	@Column(nullable = false, columnDefinition = "geometry(Point,4326)")
	private Point location;

	@Column(name = "address_text")
	private String addressText;

	/**
	 * The ward this report falls in (roadmap 2.3.4), or null.
	 *
	 * <p>A plain UUID rather than a {@code @ManyToOne}: nothing needs the ward's
	 * own fields, and an association would have to be fetched or explicitly
	 * avoided on every path that serialises a complaint.
	 */
	@Column(name = "ward_id")
	private UUID wardId;

	@Enumerated(EnumType.STRING)
	@JdbcTypeCode(SqlTypes.NAMED_ENUM)
	@Column(name = "ward_match", nullable = false, columnDefinition = "ward_match")
	private WardMatch wardMatch = WardMatch.PENDING;

	@Column(name = "created_at", nullable = false, insertable = false, updatable = false)
	private Instant createdAt;

	// Maintained by a database trigger, so never written from here.
	@Column(name = "updated_at", nullable = false, insertable = false, updatable = false)
	private Instant updatedAt;

	@OneToMany(mappedBy = "complaint", cascade = CascadeType.ALL, orphanRemoval = true)
	private List<ComplaintPhoto> photos = new ArrayList<>();

	public void addPhoto(ComplaintPhoto photo) {
		photos.add(photo);
		photo.setComplaint(this);
	}
}
