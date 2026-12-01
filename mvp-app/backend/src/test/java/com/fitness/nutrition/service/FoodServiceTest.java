package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.nutrition.entity.Food;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Khớp tên món người tập gõ (trợ lý, design-thuc-don-v1 §8.3): bỏ dấu, khớp đúng trước, rồi tên chứa chuỗi gõ. */
class FoodServiceTest {

	private static Food food(String name) {
		return new Food(name, "1 tô", BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ONE, "nguồn");
	}

	private final List<Food> foods = List.of(food("Phở bò tái"), food("Phở bò"), food("Phở gà"), food("Trà sữa trân châu"));

	@Test
	void khopDung_khongDau() {
		assertThat(FoodService.bestMatch(foods, "pho bo")).map(Food::getNameVi).contains("Phở bò");
	}

	@Test
	void tenChuaChuoiGo_layTenNganNhat() {
		assertThat(FoodService.bestMatch(foods, "phở")).map(Food::getNameVi).contains("Phở bò");
	}

	@Test
	void chuoiGoChuaTen_vanKhop() {
		assertThat(FoodService.bestMatch(foods, "1 ly trà sữa trân châu size L")).map(Food::getNameVi)
				.contains("Trà sữa trân châu");
	}

	@Test
	void dChuyenThanhD() {
		assertThat(FoodService.fold("Đậu phụ")).isEqualTo("dau phu");
	}

	@Test
	void khongKhop_rong() {
		assertThat(FoodService.bestMatch(foods, "pizza")).isEmpty();
		assertThat(FoodService.bestMatch(foods, "  ")).isEmpty();
	}
}
