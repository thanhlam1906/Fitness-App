package com.fitness.assistant.dto;

import java.time.Instant;
import java.util.UUID;

public record ThreadSummaryResponse(UUID id, String title, Instant updatedAt) {
}
