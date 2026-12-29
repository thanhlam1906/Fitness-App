package com.fitness.nutrition.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** Mức ăn tự đặt (design-dinh-duong-v1 §7.2). Sàn calo theo giới tính kiểm ở service vì cần đọc hồ sơ. */
public record NutritionTargetRequest(
		@NotNull @Max(6000) Integer kcal,
		@NotNull @Min(0) @Max(500) Integer proteinG,
		@NotNull @Min(0) @Max(500) Integer fatG) {
}
