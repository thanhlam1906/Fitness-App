package com.fitness.assistant.dto;

import com.fitness.review.dto.ReviewResponse;
import java.util.List;
import java.util.UUID;

/** pendingReviews: lần chấm của cuộc trò chuyện chưa có tin nhận xét; client hiện thẻ "Đang chấm" và poll. */
public record ThreadDetailResponse(
		UUID id, String title, List<MessageResponse> messages, List<ReviewResponse> pendingReviews) {
}
