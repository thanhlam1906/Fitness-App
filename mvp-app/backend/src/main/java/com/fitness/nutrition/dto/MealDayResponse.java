package com.fitness.nutrition.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * Một ngày của tab Thực đơn. `planned` = Dự kiến cả ngày (mọi món), `eaten` = món đã đánh dấu. `target` null khi hồ sơ
 * thiếu số đo (design-thuc-don-v1 §6).
 */
public record MealDayResponse(
		LocalDate date, List<MealEntryResponse> entries, MealTotalsResponse planned, MealTotalsResponse eaten,
		NutritionTargetResponse target) {
}
