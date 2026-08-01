package com.ugis.backend.complaint;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ComplaintRepository extends JpaRepository<Complaint, UUID> {

	@EntityGraph(attributePaths = "photos")
	Optional<Complaint> findByTrackingId(String trackingId);

	boolean existsByTrackingId(String trackingId);

	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllBy(Pageable pageable);

	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllByStatus(ComplaintStatus status, Pageable pageable);

	/**
	 * Everything inside a map viewport.
	 *
	 * {@code &&} is the PostGIS bounding-box overlap operator, which is what
	 * makes the GIST index on {@code location} do the work instead of a
	 * sequential scan. The cap is applied by the caller via {@link Pageable}.
	 */
	@Query(value = """
			SELECT * FROM complaints
			WHERE location && ST_MakeEnvelope(:minLng, :minLat, :maxLng, :maxLat, 4326)
			ORDER BY created_at DESC
			""", nativeQuery = true)
	List<Complaint> findWithinBounds(
			@Param("minLng") double minLng,
			@Param("minLat") double minLat,
			@Param("maxLng") double maxLng,
			@Param("maxLat") double maxLat,
			Pageable pageable);

	@EntityGraph(attributePaths = "photos")
	List<Complaint> findBy(Pageable pageable);

	long countByStatus(ComplaintStatus status);
}
