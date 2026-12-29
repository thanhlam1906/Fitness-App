package com.fitness.assistant.service;

import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.nutrition.dto.MealTotalsResponse;
import java.time.LocalDate;
import java.util.stream.Collectors;

/**
 * Câu chữ quanh thẻ thực đơn, do code viết từ số code tính (design-dinh-duong-v1 §7.3). Số in kiểu Việt như
 * MealImpactText: NumberGuard coi "2.400" khác "2400", nên mọi số model được dùng phải có sẵn đúng dạng này.
 */
public final class MealPlanText {

	/** Câu mẫu khi câu của model không qua được kiểm số: giữ thẻ, không có số nào. */
	static final String FALLBACK = "Mình đã lên thực đơn trong thẻ bên dưới, bạn xem rồi bấm đồng ý.";
	private static final String[] WEEKDAY = { "T2", "T3", "T4", "T5", "T6", "T7", "CN" };

	private MealPlanText() {
	}

	/** Mỗi ngày một câu: "T3 29/12: 2.350 / 2.400 calo, đạm 152 / 150 g, tinh bột 262 / 265 g, béo 57 / 60 g." */
	public static String facts(MealPlanResponse plan) {
		return plan.days().stream().map(d -> {
			MealTotalsResponse a = d.total();
			MealTotalsResponse t = d.target();
			return day(d.date()) + ": " + MealImpactText.vi(a.kcal()) + " / " + MealImpactText.vi(t.kcal())
					+ " calo, đạm " + MealImpactText.vi(a.proteinG()) + " / " + MealImpactText.vi(t.proteinG())
					+ " g, tinh bột " + MealImpactText.vi(a.carbG()) + " / " + MealImpactText.vi(t.carbG())
					+ " g, béo " + MealImpactText.vi(a.fatG()) + " / " + MealImpactText.vi(t.fatG()) + " g.";
		}).collect(Collectors.joining(" "));
	}

	static String fallback(MealPlanResponse plan) {
		return FALLBACK;
	}

	private static String day(LocalDate d) {
		return WEEKDAY[d.getDayOfWeek().getValue() - 1] + " " + d.getDayOfMonth() + "/" + d.getMonthValue();
	}
}
