package com.ugis.backend.complaint;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ComplaintRepository extends JpaRepository<Complaint, UUID> {

	@EntityGraph(attributePaths = "photos")
	Optional<Complaint> findByTrackingId(String trackingId);

	boolean existsByTrackingId(String trackingId);

	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllBy(Pageable pageable);

	@EntityGraph(attributePaths = "photos")
	Page<Complaint> findAllByStatus(ComplaintStatus status, Pageable pageable);
}
