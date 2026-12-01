package com.fitness.nutrition.dto;

import com.fitness.nutrition.entity.MealEntry;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** Một món trong thực đơn. Số là của MỘT khẩu phần, chụp lúc thêm; client nhân với `servings` để hiện calo dòng. */
public record MealEntryResponse(
		UUID id, LocalDate date, String meal, UUID foodId, String foodName, String portionLabel, BigDecimal servings,
		boolean eaten, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG, BigDecimal fatG) {

	public static MealEntryResponse from(MealEntry e) {
		return new MealEntryResponse(e.getId(), e.getEatDate(), e.getMeal(), e.getFoodId(), e.getFoodName(),
				e.getPortionLabel(), e.getServings(), e.isEaten(), e.getKcal(), e.getProteinG(), e.getCarbG(), e.getFatG());
	}
}
