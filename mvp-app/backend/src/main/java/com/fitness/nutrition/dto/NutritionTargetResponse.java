package com.fitness.nutrition.dto;

import java.math.BigDecimal;

/**
 * Mức nên ăn mỗi ngày, code tính (design-thuc-don-v1 §6). `basis` là đầu vào và hệ số đã dùng: tab hiện "Tính từ…",
 * nút "cái này sai" chụp lại cả khối này.
 */
public record NutritionTargetResponse(int kcal, int proteinG, int carbG, int fatG, BasisResponse basis) {

	public record BasisResponse(
			BigDecimal weightKg, BigDecimal heightCm, int age, String gender, int sessionsPerWeek, String goal,
			BigDecimal activityFactor, BigDecimal goalFactor) {
	}
}
