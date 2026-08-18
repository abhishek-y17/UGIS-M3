package com.ugis.backend.points;

import java.time.Instant;
import java.util.UUID;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.lang.NonNull;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Enumerated;
import jakarta.persistence.EnumType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One immutable points event (roadmap 6.1).
 *
 * <p>Deliberately has no setters. The table is append-only, and the cheapest way
 * to keep it that way is to make a modified instance impossible to construct —
 * an entity with setters is one careless {@code save()} away from silently
 * rewriting history that a leaderboard is derived from.
 *
 * <p>The user and complaint are held as raw IDs rather than {@code @ManyToOne}
 * associations. Nothing here ever needs to navigate to them: awards are written
 * from IDs already in hand, and every read is an aggregate query that joins in
 * SQL. Mapping the associations would add lazy-loading and cascade behaviour to
 * a table whose entire point is that nothing about it changes.
 */
@Entity
@Table(name = "points_ledger")
@Getter
@NoArgsConstructor
public class PointsLedger {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "user_id", nullable = false, updatable = false)
	private UUID userId;

	@Enumerated(EnumType.STRING)
	@JdbcTypeCode(SqlTypes.NAMED_ENUM)
	@Column(name = "action_type", nullable = false, updatable = false)
	private PointsAction actionType;

	/** Signed: negative rows are corrections to earlier awards. */
	@Column(nullable = false, updatable = false)
	private int points;

	@Column(name = "related_complaint_id", updatable = false)
	private UUID relatedComplaintId;

	@Column(name = "created_at", nullable = false, insertable = false, updatable = false)
	private Instant createdAt;

	@Column(updatable = false)
	private String note;

	private PointsLedger(UUID userId, PointsAction actionType, int points,
			UUID relatedComplaintId, String note) {
		this.userId = userId;
		this.actionType = actionType;
		this.points = points;
		this.relatedComplaintId = relatedComplaintId;
		this.note = note;
	}

	/** Awards an action at its defined value. */
	@NonNull
	public static PointsLedger award(UUID userId, PointsAction action, UUID complaintId) {
		return new PointsLedger(userId, action, action.points(), complaintId, null);
	}

	/**
	 * Reverses an earlier award.
	 *
	 * <p>A new row with the negated value, never an edit or a delete — the
	 * record that points were given and then taken back is itself worth keeping,
	 * and a note is required so the reason survives with it.
	 */
	@NonNull
	public static PointsLedger correction(UUID userId, PointsAction action, UUID complaintId,
			String note) {
		if (note == null || note.isBlank()) {
			throw new IllegalArgumentException("A correction must carry a reason");
		}
		return new PointsLedger(userId, action, -action.points(), complaintId, note);
	}
}
