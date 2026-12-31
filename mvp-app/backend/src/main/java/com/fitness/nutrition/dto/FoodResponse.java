package com.fitness.nutrition.dto;

import com.fitness.nutrition.entity.Food;
import java.math.BigDecimal;
import java.util.UUID;

public record FoodResponse(
		UUID id, String nameVi, String portionLabel, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG,
		BigDecimal fatG, String source, boolean active, String kind, String ingredients) {

	public static FoodResponse from(Food f) {
		return new FoodResponse(f.getId(), f.getNameVi(), f.getPortionLabel(), f.getKcal(), f.getProteinG(),
				f.getCarbG(), f.getFatG(), f.getSource(), f.isActive(), f.getKind(), f.getIngredients());
	}
}
