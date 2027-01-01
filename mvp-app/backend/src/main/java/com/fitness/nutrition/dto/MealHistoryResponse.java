package com.fitness.nutrition.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * Mức ăn theo ngày cho biểu đồ tab Thực đơn (design-ghep-bua-v1). `eatenKcal` null khi ngày đó chưa tích món nào: đó là
 * không biết, không phải ăn 0 calo. `targetKcal` là mức hiện tại, null khi hồ sơ thiếu số đo.
 */
public record MealHistoryResponse(Integer targetKcal, List<DayResponse> days) {

	public record DayResponse(LocalDate date, Integer eatenKcal) {
	}
}
