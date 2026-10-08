package com.ugis.backend.cleanup;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CleanupParticipantRepository extends JpaRepository<CleanupParticipant, UUID> {

	@EntityGraph(attributePaths = {"user"})
	List<CleanupParticipant> findAllByCleanup_IdOrderByCreatedAtAsc(UUID cleanupId);

	@EntityGraph(attributePaths = {"cleanup", "cleanup.complaint", "cleanup.owner"})
	List<CleanupParticipant> findAllByUser_IdOrderByCreatedAtDesc(UUID userId);

	@EntityGraph(attributePaths = {"cleanup", "cleanup.complaint", "cleanup.owner"})
	Page<CleanupParticipant> findAllByUser_IdOrderByCreatedAtDesc(UUID userId, Pageable pageable);

	@EntityGraph(attributePaths = {"user"})
	List<CleanupParticipant> findAllByCleanup_IdAndStatusIn(UUID cleanupId, Collection<CleanupParticipantStatus> statuses);

	Optional<CleanupParticipant> findByCleanup_IdAndUser_Id(UUID cleanupId, UUID userId);
}
