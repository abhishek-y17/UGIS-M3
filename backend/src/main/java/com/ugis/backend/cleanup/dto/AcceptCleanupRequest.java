package com.ugis.backend.cleanup.dto;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Locking a cleanup requires an identified account, unlike filing a report —
 * points ride on this identity later, so unlike {@code reporterPhone} on
 * {@code CreateComplaintRequest}, both fields here are required rather than
 * optional.
 */
public record AcceptCleanupRequest(

		@NotBlank(message = "Your name is required")
		@Size(max = 120, message = "Name is too long")
		String name,

		@NotBlank(message = "A phone number is required to lock a cleanup")
		@Pattern(regexp = "^\\+?[0-9]{10,15}$", message = "Enter a valid phone number")
		String phone,

		LocalDate plannedDate) {
}
