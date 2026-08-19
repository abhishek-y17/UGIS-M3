package com.ugis.backend.complaint.dto;

import com.ugis.backend.complaint.IssueType;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Bounds match the CHECK constraint in V1__initial_schema.sql, so a bad
 * coordinate is rejected with a readable 400 rather than a database error.
 */
public record CreateComplaintRequest(

		@NotBlank(message = "Description is required")
		@Size(min = 10, max = 2000, message = "Description must be between 10 and 2000 characters")
		String description,

		IssueType issueType,

		@NotNull(message = "Latitude is required")
		@DecimalMin(value = "11.0", message = "Latitude is outside the supported region")
		@DecimalMax(value = "15.0", message = "Latitude is outside the supported region")
		Double latitude,

		@NotNull(message = "Longitude is required")
		@DecimalMin(value = "74.0", message = "Longitude is outside the supported region")
		@DecimalMax(value = "79.0", message = "Longitude is outside the supported region")
		Double longitude,

		@Size(max = 500, message = "Address is too long")
		String addressText,

		/**
		 * The street label the picker already resolved for this point via
		 * reverse geocoding, sent along as a convenience so the backend doesn't
		 * need a second, blocking Nominatim call at submission time. Used only
		 * when {@code addressText} is blank — see
		 * {@code ComplaintService#resolveAddressText}. Freeform and unverified,
		 * same trust level as {@code addressText} itself; the backend never acts
		 * on it beyond storing it as the address.
		 */
		@Size(max = 500, message = "Address is too long")
		String geocodedAddress,

		@Size(max = 120, message = "Name is too long")
		String reporterName,

		@Pattern(regexp = "^$|^\\+?[0-9]{10,15}$", message = "Enter a valid phone number")
		String reporterPhone) {
}
