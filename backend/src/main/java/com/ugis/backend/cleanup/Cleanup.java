package com.ugis.backend.cleanup;

import java.time.Instant;
import java.util.UUID;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import com.ugis.backend.complaint.Complaint;
import com.ugis.backend.user.User;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One cleanup attempt on a complaint (roadmap Phase 5).
 *
 * <p>A row is created the moment an owner accepts — {@link #status} then moves
 * ACCEPTED → PROOF_SUBMITTED → VERIFIED, or ACCEPTED/PROOF_SUBMITTED →
 * REJECTED, at which point the complaint is re-acceptable and a fresh row is
 * created for the next attempt. Old rows are never reused or deleted, so the
 * table is also the complaint's cleanup history.
 */
@Entity
@Table(name = "cleanups")
@Getter
@Setter
@NoArgsConstructor
public class Cleanup {

	@Id
	@GeneratedValue
	private UUID id;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "complaint_id", nullable = false)
	private Complaint complaint;

	/**
	 * The verified account that locked this cleanup. Never null — unlike an
	 * anonymous complaint, a cleanup with no identified owner cannot exist; see
	 * {@code CleanupService.accept}.
	 */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "owner_user_id", nullable = false)
	private User owner;

	@Enumerated(EnumType.STRING)
	@JdbcTypeCode(SqlTypes.NAMED_ENUM)
	@Column(nullable = false, columnDefinition = "cleanup_status")
	private CleanupStatus status = CleanupStatus.ACCEPTED;

	/** Owner-announced cleaning time, shown to other citizens so they can join before it happens. */
	@Column(name = "planned_at")
	private Instant plannedAt;

	@Column(name = "proof_photo_url")
	private String proofPhotoUrl;

	/** Free text, not accounts — see {@link com.ugis.backend.points.PointsAction#ISSUE_RESOLVED}. */
	@Column(name = "participant_names")
	private String participantNames;

	@Column(name = "participant_count")
	private Integer participantCount;

	@Column(name = "accepted_at", nullable = false, insertable = false, updatable = false)
	private Instant acceptedAt;

	@Column(name = "submitted_at")
	private Instant submittedAt;

	@Column(name = "verified_at")
	private Instant verifiedAt;

	/**
	 * Always null in v1 — there is no admin account to reference, only a shared
	 * key that gates the endpoint. See the column comment in the migration.
	 */
	@Column(name = "verified_by")
	private UUID verifiedBy;
}
