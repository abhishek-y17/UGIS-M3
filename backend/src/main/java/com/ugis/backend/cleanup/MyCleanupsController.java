package com.ugis.backend.cleanup;

import java.util.List;
import java.util.Map;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.ugis.backend.cleanup.dto.MyCleanupSummary;

/**
 * 7.5 — the caller's own cleanups, for the profile's "my activity" view. A
 * separate controller from {@link CleanupController} because that one is
 * keyed by tracking ID under {@code /api/complaints/{trackingId}/cleanup};
 * this one has no complaint in its path at all.
 */
@RestController
@RequestMapping("/api/cleanups")
public class MyCleanupsController {

	private static final int MAX_PAGE_SIZE = 100;

	private final CleanupService service;

	public MyCleanupsController(CleanupService service) {
		this.service = service;
	}

	@GetMapping("/mine")
	public Map<String, Object> mine(
			@AuthenticationPrincipal Jwt jwt,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {

		PageRequest pageable = PageRequest.of(
				Math.max(page, 0),
				Math.clamp(size, 1, MAX_PAGE_SIZE),
				Sort.unsorted());

		Page<MyCleanupSummary> result = service.mine(jwt, pageable);
		List<MyCleanupSummary> items = result.getContent();
		return Map.of(
				"items", items,
				"page", result.getNumber(),
				"size", result.getSize(),
				"totalItems", result.getTotalElements(),
				"totalPages", result.getTotalPages(),
				"hasMore", result.hasNext());
	}
}
