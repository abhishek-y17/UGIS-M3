package com.ugis.backend.ward;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WardRepository extends JpaRepository<Ward, UUID> {

	/**
	 * 2.3.4 — the ward containing a point, or empty if it falls outside every
	 * ward.
	 *
	 * <p>{@code &&} runs first so the GIST index on {@code boundary} narrows the
	 * candidates to a handful of bounding boxes; {@code ST_Contains} then does
	 * the exact test on those.
	 *
	 * <p>{@code ST_Contains} excludes points lying exactly on a boundary, so a
	 * report on a shared edge between two wards matches neither and is recorded
	 * as OUTSIDE rather than being assigned arbitrarily. With GPS accurate to
	 * metres and boundaries stored to seven decimal places, an exact edge hit is
	 * effectively unreachable — and guessing between two wards would be worse
	 * than saying nothing.
	 */
	@Query(value = """
			SELECT id FROM wards
			WHERE boundary && ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)
			  AND ST_Contains(boundary, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326))
			LIMIT 1
			""", nativeQuery = true)
	Optional<UUID> findIdContaining(@Param("lng") double lng, @Param("lat") double lat);
}
