package com.fitness.assistant.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Một tin khi mở lại cuộc trò chuyện. card null = tin chỉ có chữ. */
public record MessageResponse(
		UUID id, String role, String text, List<String> sourceTitles, CardResponse card, Instant createdAt) {
}
