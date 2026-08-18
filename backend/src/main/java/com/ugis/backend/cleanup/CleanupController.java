package com.ugis.backend.cleanup;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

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

	/** Lock this complaint to a verified (phone-identified) account. */
	@PostMapping("/accept")
	public ResponseEntity<CleanupInfo> accept(
			@PathVariable String trackingId,
			@Valid @RequestBody AcceptCleanupRequest request) {
		return ResponseEntity.status(HttpStatus.CREATED).body(service.accept(trackingId, request));
	}

	/**
	 * The owner submits proof. {@code phone} re-identifies the caller as the
	 * owner — there is no session to check instead. Participant fields are
	 * optional, free text, and never earn points — see PointsAction.
	 */
	@PostMapping(path = "/proof", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public CleanupInfo submitProof(
			@PathVariable String trackingId,
			@RequestParam String phone,
			@RequestParam("file") MultipartFile file,
			@RequestParam(required = false) String participantNames,
			@RequestParam(required = false) Integer participantCount) {
		return service.submitProof(trackingId, phone, file, participantNames, participantCount);
	}

	/** The latest cleanup attempt on this complaint, or 204 if there has never been one. */
	@GetMapping
	public ResponseEntity<CleanupInfo> current(@PathVariable String trackingId) {
		return service.current(trackingId)
				.map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.noContent().build());
	}
}
