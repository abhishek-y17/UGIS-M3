package com.ugis.backend.user.dto;

import java.time.Instant;
import java.util.UUID;

import com.ugis.backend.user.User;
import com.ugis.backend.user.UserRole;

/** What a logged-in citizen sees about their own account. */
public record ProfileResponse(UUID id, String email, String name, UserRole role, Instant createdAt) {

	public static ProfileResponse from(User u) {
		return new ProfileResponse(u.getId(), u.getEmail(), u.getName(), u.getRole(), u.getCreatedAt());
	}
}
