package com.fitness.nutrition.service;

/** Đề xuất thực đơn sai luật: câu tiếng Việt trả lại cho mô hình sửa, không hiện thẻ (design-dinh-duong-v1 §7.3 bước 3). */
public class MealPlanInvalidException extends RuntimeException {

	// Chỉ sai chỗ chọn món (bữa quá ít, lặp món): sửa vài bữa là được, trợ lý ghép phần gửi lại với lần này.
	private final boolean partial;

	public MealPlanInvalidException(String message) {
		this(message, false);
	}

	public MealPlanInvalidException(String message, boolean partial) {
		super(message);
		this.partial = partial;
	}

	public boolean partial() {
		return partial;
	}
}
