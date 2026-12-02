package com.fitness.nutrition.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Thêm một hay nhiều món vào một ngày, trong một giao dịch: nút "Thêm vào thực đơn hôm nay" của thẻ trợ lý gửi cả mâm một lần. */
public record MealAddRequest(@NotNull LocalDate date, @NotEmpty @Size(max = 20) List<@Valid ItemRequest> items) {

	public record ItemRequest(@NotNull String meal, @NotNull UUID foodId, @NotNull BigDecimal servings, boolean eaten) {
	}
}
