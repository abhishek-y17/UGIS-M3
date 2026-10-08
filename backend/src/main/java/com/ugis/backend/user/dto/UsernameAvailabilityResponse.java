package com.ugis.backend.user.dto;

public record UsernameAvailabilityResponse(
		String username,
		boolean available,
		boolean valid,
		String status,
		String message) {
}
