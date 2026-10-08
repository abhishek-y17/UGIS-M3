package com.ugis.backend.user;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.ugis.backend.user.UsernamePolicy.UsernameCandidate;
import com.ugis.backend.user.dto.UsernameAvailabilityResponse;

@RestController
public class UsernameController {

	private final UsernamePolicy policy;
	private final UserRepository users;

	public UsernameController(UsernamePolicy policy, UserRepository users) {
		this.policy = policy;
		this.users = users;
	}

	@GetMapping("/api/usernames/check")
	public UsernameAvailabilityResponse check(@RequestParam String username) {
		UsernameCandidate candidate = policy.check(username);
		if (!candidate.usable()) {
			String status = candidate.blocked() ? "BLOCKED" : "INVALID";
			return new UsernameAvailabilityResponse(
					candidate.username(), false, false, status, candidate.message());
		}
		if (users.existsByUsernameNormalized(candidate.normalized())) {
			return new UsernameAvailabilityResponse(
					candidate.username(), false, true, "TAKEN", "Username is already taken.");
		}
		return new UsernameAvailabilityResponse(
				candidate.username(), true, true, "AVAILABLE", "Username is available.");
	}
}
