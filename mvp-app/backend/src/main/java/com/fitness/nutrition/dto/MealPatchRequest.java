package com.fitness.nutrition.dto;

import java.math.BigDecimal;

/** Mọi trường tuỳ chọn: null thì giữ nguyên. */
public record MealPatchRequest(BigDecimal servings, String meal, Boolean eaten) {
}
