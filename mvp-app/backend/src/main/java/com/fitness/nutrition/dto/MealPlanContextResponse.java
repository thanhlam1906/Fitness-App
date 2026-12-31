package com.fitness.nutrition.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Bối cảnh cho mô hình lên thực đơn: mức ăn, bữa đã bật, Không ăn, Dị ứng, món được chọn (đã bỏ món dính hai danh sách
 * đó) và món đang có từng ngày. `target` null khi chưa có mức ăn; `note` báo khi khoảng ngày bị cắt.
 */
public record MealPlanContextResponse(LocalDate from, LocalDate to, String note, MealTotalsResponse target,
		List<String> meals, List<String> avoid, List<String> allergies, List<FoodLineResponse> foods, List<DayLineResponse> days) {

	/** kind: loại món, món nền ghi BASE, canh ghi SOUP (MealPlanService.shownKind). */
	public record FoodLineResponse(UUID id, String nameVi, String portionLabel, int kcal, int proteinG, int carbG, int fatG,
			String kind) {
	}

	public record DayLineResponse(LocalDate date, List<EntryLineResponse> entries) {
	}

	/** blocked: món dính Không ăn hay Dị ứng, theo tên hay nguyên liệu. */
	public record EntryLineResponse(UUID id, String meal, String nameVi, BigDecimal servings, boolean eaten,
			boolean blocked) {
	}
}
