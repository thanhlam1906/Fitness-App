package com.fitness.nutrition.service;

/** Đề xuất thực đơn sai luật: câu tiếng Việt trả lại cho mô hình sửa, không hiện thẻ (design-dinh-duong-v1 §7.3 bước 3). */
public class MealPlanInvalidException extends RuntimeException {

	public MealPlanInvalidException(String message) {
		super(message);
	}
}
