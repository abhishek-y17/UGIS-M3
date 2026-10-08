package com.ugis.backend.points;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Reads and appends to the ledger (roadmap 6.1, 6.4).
 *
 * <p>Extends {@link JpaRepository} for {@code save} and counting, and nothing
 * here adds an update or delete path — the table is append-only, and the way to
 * keep an invariant is to not build the door that breaks it. {@code save} on a
 * {@link PointsLedger} can only ever insert, because the entity has no setters
 * and no way to arrive holding an existing ID.
 *
 * <p>Every ranking is computed here in SQL rather than cached. See the migration
 * for why there is no Redis and no stored total.
 */
public interface PointsLedgerRepository extends JpaRepository<PointsLedger, UUID> {

	/**
	 * One row of a leaderboard.
	 *
	 * <p>An interface projection rather than a class: these come from native
	 * queries with window functions that no entity models, and materialising
	 * them into entities would mean loading the whole ledger to add up numbers
	 * Postgres has already added up.
	 */
	interface LeaderboardRow {
		UUID getUserId();

		String getDisplayName();

		long getTotalPoints();

		long getRankPosition();
	}

	/**
	 * Overall standings.
	 *
	 * <p>{@code RANK()} rather than {@code ROW_NUMBER()}: two citizens on the
	 * same score are genuinely joint, and numbering them 4 and 5 would invent a
	 * distinction the data does not support. It also runs before {@code LIMIT},
	 * so rank is the position on the whole board, not within the page — page two
	 * starts at 21, not at 1.
	 *
	 * <p>Ordering breaks ties by name so pagination is stable. Without a total
	 * order, two pages can show the same person twice and omit someone else.
	 */
	@Query(value = """
			WITH totals AS (
			    SELECT l.user_id, SUM(l.points) AS total
			    FROM points_ledger l
			    JOIN users u ON u.id = l.user_id
			    WHERE u.role <> 'ADMIN'
			    GROUP BY l.user_id
			)
			SELECT u.id            AS "userId",
			       u.name          AS "displayName",
			       t.total         AS "totalPoints",
			       RANK() OVER (ORDER BY t.total DESC) AS "rankPosition"
			FROM totals t
			JOIN users u ON u.id = t.user_id
			ORDER BY t.total DESC, u.name ASC
			LIMIT :limit OFFSET :offset
			""", nativeQuery = true)
	List<LeaderboardRow> overall(@Param("limit") int limit, @Param("offset") int offset);

	@Query(value = """
			SELECT count(DISTINCT l.user_id)
			FROM points_ledger l
			JOIN users u ON u.id = l.user_id
			WHERE u.role <> 'ADMIN'
			""", nativeQuery = true)
	long countOverall();

	@Query(value = """
			SELECT COALESCE(SUM(points), 0)
			FROM points_ledger
			WHERE user_id = :userId
			""", nativeQuery = true)
	long totalPointsFor(@Param("userId") UUID userId);

	/**
	 * Standings within one zone.
	 *
	 * <p>Attribution runs ledger row → complaint → ward → zone, so a citizen's
	 * score on this board counts only the points they earned from complaints in
	 * this zone. Someone active in three zones appears on three boards with three
	 * different totals, and on the overall board with the sum — which is the
	 * behaviour a local leaderboard has to have to mean anything locally.
	 *
	 * <p>Keyed on {@code corporation_id || '-' || zone}, never on {@code zone}
	 * alone. Zone codes are only "Zone1".."Zone8" and repeat across all five
	 * corporations, so the bare code would silently merge five different places
	 * into one board — the same trap that made ward_id unusable as a key.
	 *
	 * <p>The join is inner, so a ledger row with no complaint attached — a manual
	 * award, or a row whose complaint was later deleted — counts on the overall
	 * board but not here. It belongs to no zone, and guessing one would be worse.
	 */
	@Query(value = """
			WITH totals AS (
			    SELECT l.user_id, SUM(l.points) AS total
			    FROM points_ledger l
			    JOIN complaints c ON c.id = l.related_complaint_id
			    JOIN wards w      ON w.id = c.ward_id
			    JOIN users u      ON u.id = l.user_id
			    WHERE w.corporation_id || '-' || w.zone = :zoneKey
			      AND u.role <> 'ADMIN'
			    GROUP BY l.user_id
			)
			SELECT u.id    AS "userId",
			       u.name  AS "displayName",
			       t.total AS "totalPoints",
			       RANK() OVER (ORDER BY t.total DESC) AS "rankPosition"
			FROM totals t
			JOIN users u ON u.id = t.user_id
			ORDER BY t.total DESC, u.name ASC
			LIMIT :limit OFFSET :offset
			""", nativeQuery = true)
	List<LeaderboardRow> byZone(@Param("zoneKey") String zoneKey,
			@Param("limit") int limit, @Param("offset") int offset);

	@Query(value = """
			SELECT count(DISTINCT l.user_id)
			FROM points_ledger l
			JOIN complaints c ON c.id = l.related_complaint_id
			JOIN wards w      ON w.id = c.ward_id
			JOIN users u      ON u.id = l.user_id
			WHERE w.corporation_id || '-' || w.zone = :zoneKey
			  AND u.role <> 'ADMIN'
			""", nativeQuery = true)
	long countByZone(@Param("zoneKey") String zoneKey);

	/** Standings within one ward. Same attribution as {@link #byZone}, one level finer. */
	@Query(value = """
			WITH totals AS (
			    SELECT l.user_id, SUM(l.points) AS total
			    FROM points_ledger l
			    JOIN complaints c ON c.id = l.related_complaint_id
			    JOIN users u      ON u.id = l.user_id
			    WHERE c.ward_id = :wardId
			      AND u.role <> 'ADMIN'
			    GROUP BY l.user_id
			)
			SELECT u.id    AS "userId",
			       u.name  AS "displayName",
			       t.total AS "totalPoints",
			       RANK() OVER (ORDER BY t.total DESC) AS "rankPosition"
			FROM totals t
			JOIN users u ON u.id = t.user_id
			ORDER BY t.total DESC, u.name ASC
			LIMIT :limit OFFSET :offset
			""", nativeQuery = true)
	List<LeaderboardRow> byWard(@Param("wardId") UUID wardId,
			@Param("limit") int limit, @Param("offset") int offset);

	@Query(value = """
			SELECT count(DISTINCT l.user_id)
			FROM points_ledger l
			JOIN complaints c ON c.id = l.related_complaint_id
			JOIN users u      ON u.id = l.user_id
			WHERE c.ward_id = :wardId
			  AND u.role <> 'ADMIN'
			""", nativeQuery = true)
	long countByWard(@Param("wardId") UUID wardId);
}
