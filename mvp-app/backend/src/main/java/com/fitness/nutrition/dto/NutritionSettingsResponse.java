package com.fitness.nutrition.dto;

import java.util.List;

/** Mục Dinh dưỡng trong Hồ sơ. `minKcal` là sàn calo theo giới tính; `target` null khi chưa có gợi ý lẫn số tự đặt. */
public record NutritionSettingsResponse(
		List<String> meals, List<String> avoid, List<String> allergies, int minKcal, NutritionTargetResponse target) {
}
