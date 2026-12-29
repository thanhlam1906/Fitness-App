package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.dto.MealTotalsResponse;
import com.fitness.nutrition.dto.NutritionTargetResponse;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Câu tổng của nhiều món trong một câu hỏi: đủ số để trợ lý khỏi tự trừ (số tự trừ bị NumberGuard bỏ cả câu). */
class MealImpactTextTest {

	private static MealImpactResponse phoVaTraSua(int after) {
		return new MealImpactResponse(LocalDate.of(2026, 12, 25), List.of(item("Phở bò"), item("Trà sữa")),
				new MealTotalsResponse(0, 0, 0, 0), new MealTotalsResponse(after, 0, 0, 0),
				new NutritionTargetResponse(2450, 78, 382, 68, false, null, null), null, List.of(), null);
	}

	private static MealImpactResponse.ItemResponse item(String name) {
		return new MealImpactResponse.ItemResponse(UUID.randomUUID(), name, "1 phần", BigDecimal.ONE, BigDecimal.TEN,
				BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ONE);
	}

	@Test
	void anCaHaiMon_noiRoConBaoNhieu() {
		assertThat(MealImpactText.together(phoVaTraSua(928)))
				.isEqualTo("Nếu ăn cả Phở bò và Trà sữa: cả ngày dự kiến 928 / 2.450 calo, còn 1.522 calo.");
	}

	@Test
	void anCaHaiMon_noiRoVuotBaoNhieu() {
		assertThat(MealImpactText.together(phoVaTraSua(2600)))
				.isEqualTo("Nếu ăn cả Phở bò và Trà sữa: cả ngày dự kiến 2.600 / 2.450 calo, vượt 150 calo.");
	}
}
