package com.fitness.nutrition.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Đề xuất thực đơn mô hình gửi qua tool: chỉ id món, bữa, dòng muốn bỏ. Khẩu phần do code tính (MealPlanPortions). */
public record MealPlanDraft(List<Day> days) {

	public record Day(LocalDate date, List<Meal> meals, List<UUID> removeEntryIds) {
	}

	public record Meal(String meal, List<Food> foods) {
	}

	/** fixedServings null: code chọn khẩu phần; khác null: món người dùng gọi đích danh, giữ nguyên số. */
	public record Food(UUID foodId, BigDecimal fixedServings) {
	}
}
