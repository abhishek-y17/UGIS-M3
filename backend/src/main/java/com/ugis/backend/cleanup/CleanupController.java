package com.ugis.backend.cleanup;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;

import com.ugis.backend.cleanup.dto.AddCleanupParticipantRequest;
import com.ugis.backend.cleanup.dto.AcceptCleanupRequest;
import com.ugis.backend.cleanup.dto.CleanupInfo;

import jakarta.validation.Valid;

/**
 * The citizen-facing side of Phase 5 — accepting a cleanup, submitting proof,
 * and reading the current state. Keyed by tracking ID, same as
 * {@code ComplaintController}. Admin verification lives separately in
 * {@link AdminCleanupController}, behind the admin-key gate.
 */
@RestController
@RequestMapping("/api/complaints/{trackingId}/cleanup")
public class CleanupController {

	private final CleanupService service;

	public CleanupController(CleanupService service) {
		this.service = service;
	}

	/** Lock this complaint to the caller's account. Authenticated only (Phase 7). */
	@PostMapping("/accept")
	public ResponseEntity<CleanupInfo> accept(
			@PathVariable String trackingId,
			@Valid @RequestBody AcceptCleanupRequest request,
			@AuthenticationPrincipal Jwt jwt) {
		return ResponseEntity.status(HttpStatus.CREATED).body(service.accept(trackingId, request, jwt));
	}

	@PostMapping("/apply")
	public CleanupInfo apply(
			@PathVariable String trackingId,
			@AuthenticationPrincipal Jwt jwt) {
		return service.apply(trackingId, jwt);
	}

	@PostMapping("/participants")
	public CleanupInfo invite(
			@PathVariable String trackingId,
			@Valid @RequestBody AddCleanupParticipantRequest request,
			@AuthenticationPrincipal Jwt jwt) {
		return service.invite(trackingId, request, jwt);
	}

	@PostMapping("/participants/me/accept")
	public CleanupInfo acceptInvite(
			@PathVariable String trackingId,
			@AuthenticationPrincipal Jwt jwt) {
		return service.acceptInvite(trackingId, jwt);
	}

	@PostMapping("/participants/{participantId}/approve")
	public CleanupInfo approveParticipant(
			@PathVariable String trackingId,
			@PathVariable UUID participantId,
			@AuthenticationPrincipal Jwt jwt) {
		return service.approveParticipant(trackingId, participantId, jwt);
	}

	@PostMapping("/participants/{participantId}/reject")
	public CleanupInfo rejectParticipant(
			@PathVariable String trackingId,
			@PathVariable UUID participantId,
			@AuthenticationPrincipal Jwt jwt) {
		return service.rejectParticipant(trackingId, participantId, jwt);
	}

	/**
	 * The owner submits proof. {@code participantNames} is optional, free text,
	 * and never earns points — see PointsAction. The participant count is not
	 * accepted from the client at all; it is always derived server-side from
	 * the names list (see {@code CleanupService}), so the two can never disagree.
	 */
	@PostMapping(path = "/proof", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public CleanupInfo submitProof(
			@PathVariable String trackingId,
			@AuthenticationPrincipal Jwt jwt,
			@RequestParam("file") MultipartFile file,
			@RequestParam(required = false) String participantNames) {
		return service.submitProof(trackingId, jwt, file, participantNames);
	}

	/** The latest cleanup attempt on this complaint, or 204 if there has never been one. */
	@GetMapping
	public ResponseEntity<CleanupInfo> current(@PathVariable String trackingId) {
		return service.current(trackingId)
				.map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.noContent().build());
	}
}
