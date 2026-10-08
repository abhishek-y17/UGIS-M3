package com.ugis.backend.cleanup.dto;

import java.util.UUID;

import com.ugis.backend.cleanup.CleanupParticipant;
import com.ugis.backend.cleanup.CleanupParticipantStatus;

public record CleanupParticipantSummary(
		UUID id,
		UUID userId,
		String name,
		CleanupParticipantStatus status) {

	public static CleanupParticipantSummary from(CleanupParticipant participant) {
		return new CleanupParticipantSummary(
				participant.getId(),
				participant.getUser().getId(),
				participant.getUser().getName(),
				participant.getStatus());
	}
}
