package com.fitness.nutrition.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Đề xuất thực đơn mô hình gửi qua tool: chỉ id món, bữa, dòng muốn bỏ. Khẩu phần do code tính (MealPlanPortions). */
public record MealPlanRequest(List<DayRequest> days) {

	public record DayRequest(LocalDate date, List<MealRequest> meals, List<UUID> removeEntryIds) {
	}

	public record MealRequest(String meal, List<ItemRequest> foods) {
	}

	/** fixedServings null: code chọn khẩu phần; khác null: món người dùng gọi đích danh, giữ nguyên số. */
	public record ItemRequest(UUID foodId, BigDecimal fixedServings) {
	}
}
