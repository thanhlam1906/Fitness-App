package com.fitness.nutrition.dto;

import java.math.BigDecimal;

/**
 * Mức ăn mỗi ngày đang dùng (design-thuc-don-v1 §6, design-dinh-duong-v1 §7.2). `custom` true là số người dùng tự đặt;
 * `suggested` là số code gợi ý từ hồ sơ, null khi hồ sơ thiếu cân nặng, chiều cao hay năm sinh. `basis` là đầu vào và
 * hệ số của số gợi ý: tab hiện "Tính từ…", nút "cái này sai" chụp lại cả khối này.
 */
public record NutritionTargetResponse(
		int kcal, int proteinG, int carbG, int fatG, boolean custom, SuggestedResponse suggested, BasisResponse basis) {

	public record SuggestedResponse(int kcal, int proteinG, int carbG, int fatG) {
	}

	/** formula: MIFFLIN (theo cân nặng, chiều cao, tuổi) hay KATCH (theo khối nạc, khi có % mỡ). */
	public record BasisResponse(
			BigDecimal weightKg, BigDecimal heightCm, int age, String gender, int sessionsPerWeek, String goal,
			BigDecimal activityFactor, BigDecimal goalFactor, String formula, Integer bodyFatPct) {
	}
}
