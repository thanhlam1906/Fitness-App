package com.fitness.nutrition.dto;

/** Tổng calo và 3 chất, đã làm tròn tới số nguyên (gram, calo). */
public record MealTotalsResponse(int kcal, int proteinG, int carbG, int fatG) {
}
