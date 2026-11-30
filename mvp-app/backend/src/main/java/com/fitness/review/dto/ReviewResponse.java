package com.fitness.review.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Màn 9 concept-frontend-v1.md — kết quả chấm form. Mỗi check một dòng, đúng
 * một dòng isPrimary = "lỗi quan trọng nhất" (C5). reviewResultId đi kèm để
 * nút "góp ý này sai" (C6) gắn được vào đúng dòng.
 */
public record ReviewResponse(
		UUID id,
		UUID exerciseId,
		String exerciseName,
		String status,
		String rejectReason,
		String error,
		Instant createdAt,
		Instant finishedAt,
		List<String> viewpoints,
		List<CheckResultResponse> checks,
		UUID threadId,
		UUID parentRequestId,
		List<ClipResultResponse> clips,
		List<String> neededViews,
		// GRADE | DETECT (design-nhan-bai-video-v1): thẻ đang xử lý của lần nhận bài không có tên bài.
		String kind) {

	/**
	 * Kết luận của analyzer cho từng video (design-cham-form-chat-v1 §5.2): hợp lệ, hoặc lý do và câu nhắc do code
	 * viết. Không kèm số đo thô của video lỗi.
	 */
	public record ClipResultResponse(int index, String view, boolean valid, String reason, String message) {
	}

	/** code: kết quả rule cũ (qua form_checks). name: mục do LLM chấm (từ V11). */
	public record CheckResultResponse(
			UUID id,
			String code,
			String name,
			String verdict,
			BigDecimal confidence,
			String measured,
			String cueTextVi,
			boolean isPrimary) {
	}
}
