package com.fitness.nutrition.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

/** Admin thêm, sửa món. Nguồn bắt buộc: mỗi con số phải chỉ ra được lấy từ đâu (design-thuc-don-v1 §5.2). */
public record FoodRequest(
		@NotBlank @Size(max = 120) String nameVi,
		@NotBlank @Size(max = 60) String portionLabel,
		@NotNull @DecimalMin("0") @DecimalMax("99999") BigDecimal kcal,
		@NotNull @DecimalMin("0") @DecimalMax("9999") BigDecimal proteinG,
		@NotNull @DecimalMin("0") @DecimalMax("9999") BigDecimal carbG,
		@NotNull @DecimalMin("0") @DecimalMax("9999") BigDecimal fatG,
		@NotBlank @Size(max = 500) String source,
		@NotNull @Pattern(regexp = "MAIN|SIDE|FRUIT|DRINK|SWEET|VEG") String kind,
		@Size(max = 300) String ingredients) {

	/** Món không ghi nguyên liệu. */
	public FoodRequest(String nameVi, String portionLabel, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG,
			BigDecimal fatG, String source, String kind) {
		this(nameVi, portionLabel, kcal, proteinG, carbG, fatG, source, kind, null);
	}
}
