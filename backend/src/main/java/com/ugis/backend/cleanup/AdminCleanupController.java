package com.ugis.backend.cleanup;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.lang.NonNull;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.ugis.backend.cleanup.dto.AdminCleanupSummary;

/**
 * Manual verification queue (roadmap Phase 5, no CV yet — a human looks at
 * the proof photo). Every path under {@code /api/admin/**} requires
 * {@code ROLE_ADMIN} — see {@code SecurityConfig} and
 * {@code SupabaseJwtAuthenticationConverter} — not anything in this class.
 */
@RestController
@RequestMapping("/api/admin/cleanups")
public class AdminCleanupController {

	private static final int MAX_PAGE_SIZE = 100;

	private final CleanupService service;

	public AdminCleanupController(CleanupService service) {
		this.service = service;
	}

	/** Proofs waiting for a decision, oldest first. */
	@GetMapping("/pending")
	public Map<String, Object> pending(
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {
		Page<AdminCleanupSummary> result = service.pending(
				PageRequest.of(Math.max(page, 0), Math.clamp(size, 1, MAX_PAGE_SIZE)));
		List<AdminCleanupSummary> items = result.getContent();
		return Map.of(
				"items", items,
				"page", result.getNumber(),
				"size", result.getSize(),
				"totalItems", result.getTotalElements(),
				"hasMore", result.hasNext());
	}

	/** Verify: complaint -> RESOLVED, cleanup -> VERIFIED, points awarded. */
	@PostMapping("/{cleanupId}/verify")
	public AdminCleanupSummary verify(@PathVariable @NonNull UUID cleanupId, @AuthenticationPrincipal Jwt jwt) {
		return service.verify(cleanupId, jwt);
	}

	/** Reject: complaint -> REPORTED (re-acceptable), cleanup -> REJECTED, no points. */
	@PostMapping("/{cleanupId}/reject")
	public AdminCleanupSummary reject(@PathVariable @NonNull UUID cleanupId) {
		return service.reject(cleanupId);
	}
}
