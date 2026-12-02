package com.fitness.assistant.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * "Thêm vào thực đơn hôm nay" trên thẻ ảnh hưởng: các món đang hiện trên thẻ (người tập có thể đã đổi món, đổi khẩu phần). Chỉ gửi
 * id món và khẩu phần; số calo lấy lại từ DB, không nhận từ client.
 */
public record MealLogRequest(@NotNull String meal, @NotEmpty @Size(max = 10) List<@Valid ItemRequest> items) {

	public record ItemRequest(@NotNull UUID foodId, @NotNull BigDecimal servings) {
	}
}
