package com.fitness.nutrition.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Thẻ "Nếu ăn thêm" của trợ lý (design-thuc-don-v1 §8.2). Lưu nguyên khối này làm dẫn chứng của câu trả lời lúc hỏi:
 * món, khẩu phần, số một khẩu phần, tổng trước và sau, mức nên ăn. `loggedMeal` khác null khi đã bấm "Thêm vào thực đơn hôm nay".
 * `unknownNames`: món AI thấy trong ảnh mà danh sách không có, chỉ để người tập biết AI đã thấy gì. `loggedItems`: món
 * và khẩu phần thực sự đã ghi (người tập có thể đã đổi món trên thẻ), số chụp từ DB lúc ghi.
 */
public record MealImpactResponse(
		LocalDate date, List<ItemResponse> items, MealTotalsResponse before, MealTotalsResponse after,
		NutritionTargetResponse target, String loggedMeal, List<String> unknownNames, List<ItemResponse> loggedItems) {

	public record ItemResponse(
			UUID foodId, String nameVi, String portionLabel, BigDecimal servings, BigDecimal kcal, BigDecimal proteinG,
			BigDecimal carbG, BigDecimal fatG) {
	}

	public MealImpactResponse logged(String meal, List<ItemResponse> logged) {
		return new MealImpactResponse(date, items, before, after, target, meal, unknownNames, logged);
	}
}
