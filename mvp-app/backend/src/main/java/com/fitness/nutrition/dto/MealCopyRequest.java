package com.fitness.nutrition.dto;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

public record MealCopyRequest(@NotNull LocalDate from, @NotNull LocalDate to) {
}
