package com.fitness.nutrition.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Bản chụp thẻ thực đơn đề xuất, lưu trong `assistant_messages.cards` làm dẫn chứng của câu trả lời. Số ở từng dòng là
 * số một khẩu phần như MealEntry; `total`, `target` là cả ngày. status: PROPOSED, APPLIED, SUPERSEDED.
 */
public record MealPlanResponse(String status, LocalDate from, LocalDate to, boolean allergyNote, List<DayResponse> days) {

	public MealPlanResponse withStatus(String next) {
		return new MealPlanResponse(next, from, to, allergyNote, days);
	}

	public record DayResponse(LocalDate date, List<LineResponse> kept, List<LineResponse> added,
			List<LineResponse> removed, MealTotalsResponse total, MealTotalsResponse target) {
	}

	/** entryId null với món thêm. */
	public record LineResponse(UUID entryId, UUID foodId, String meal, String nameVi, String portionLabel,
			BigDecimal servings, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG, BigDecimal fatG) {
	}
}
