package com.ugis.backend.cleanup.dto;

import jakarta.validation.constraints.NotBlank;

public record AddCleanupParticipantRequest(@NotBlank String username) {
}
