package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.nutrition.dto.MealTotalsResponse;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class MealPlanTextTest {

	private static MealPlanResponse plan() {
		return new MealPlanResponse("PROPOSED", LocalDate.of(2026, 12, 29), LocalDate.of(2026, 12, 29), false,
				List.of(new MealPlanResponse.DayResponse(LocalDate.of(2026, 12, 29), List.of(), List.of(), List.of(),
						new MealTotalsResponse(2350, 152, 262, 57), new MealTotalsResponse(2400, 150, 265, 60))));
	}

	/** Số kiểu Việt: NumberGuard coi "2.350" khác "2350", model chỉ được dùng số viết đúng như đây. */
	@Test
	void facts_moiNgayMotCau_soKieuViet() {
		assertThat(MealPlanText.facts(plan()))
				.isEqualTo("T3 29/12: 2.350 / 2.400 calo, đạm 152 / 150 g, tinh bột 262 / 265 g, béo 57 / 60 g.");
	}

	@Test
	void fallback_khongCoChuSo() {
		assertThat(MealPlanText.FALLBACK).doesNotContainPattern("\\d");
	}
}
