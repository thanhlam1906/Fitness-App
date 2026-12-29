package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.nutrition.service.MealPlanPortions.NewFood;
import com.fitness.nutrition.service.MealPlanPortions.Nutrients;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class MealPlanPortionsTest {

	// Số tròn để dễ kiểm: calo, đạm, tinh bột, béo của một phần.
	static final Nutrients PHO_BO = new Nutrients(450, 25, 60, 12);
	static final Nutrients COM_GA = new Nutrients(600, 35, 75, 18);
	static final Nutrients UC_GA = new Nutrients(165, 31, 0, 4);
	static final Nutrients TRUNG = new Nutrients(70, 6, 0, 5);
	static final Nutrients COM_TRANG = new Nutrients(200, 4, 44, 0);
	static final Nutrients SUA_CHUA = new Nutrients(100, 4, 15, 3);
	static final Nutrients CHUOI = new Nutrients(90, 1, 23, 0);
	static final Nutrients DAY = new Nutrients(2400, 150, 300, 67);
	static final Set<String> ALL = Set.of("BREAKFAST", "LUNCH", "DINNER", "SNACK");

	static NewFood f(String meal, Nutrients n) {
		return new NewFood(meal, n, null);
	}

	static final List<NewFood> CA_NGAY = List.of(f("BREAKFAST", PHO_BO), f("LUNCH", COM_GA), f("LUNCH", UC_GA),
			f("DINNER", COM_TRANG), f("DINNER", UC_GA), f("DINNER", TRUNG), f("SNACK", SUA_CHUA), f("SNACK", CHUOI));

	static double kcal(List<NewFood> foods, List<BigDecimal> servings, String meal) {
		return IntStream.range(0, foods.size()).filter(i -> meal == null || foods.get(i).meal().equals(meal))
				.mapToDouble(i -> foods.get(i).perServing().kcal() * servings.get(i).doubleValue()).sum();
	}

	@Test
	void caNgay_calolotTrong10PhanTram() {
		List<BigDecimal> s = MealPlanPortions.portions(DAY, ALL, Map.of(), CA_NGAY);
		assertThat(kcal(CA_NGAY, s, null)).isBetween(2160.0, 2640.0);
	}

	@Test
	void buocNuaPhan_trongKhoang() {
		for (BigDecimal s : MealPlanPortions.portions(DAY, ALL, Map.of(), CA_NGAY)) {
			assertThat(s.remainder(new BigDecimal("0.5"))).isEqualByComparingTo("0");
			assertThat(s).isBetween(new BigDecimal("0.5"), new BigDecimal("3"));
		}
	}

	@Test
	void goiDichDanh_giuSo() {
		List<NewFood> foods = List.of(new NewFood("BREAKFAST", TRUNG, new BigDecimal("2")),
				new NewFood("LUNCH", TRUNG, BigDecimal.ONE), f("LUNCH", COM_GA));
		List<BigDecimal> s = MealPlanPortions.portions(DAY, ALL, Map.of(), foods);
		assertThat(s.get(0)).isEqualByComparingTo("2");
		assertThat(s.get(1)).isEqualByComparingTo("1");
	}

	@Test
	void chiXepBuaSang_nhamMotPhanTu() {
		List<NewFood> foods = List.of(f("BREAKFAST", PHO_BO), f("BREAKFAST", TRUNG));
		List<BigDecimal> s = MealPlanPortions.portions(DAY, ALL, Map.of(), foods);
		assertThat(kcal(foods, s, "BREAKFAST")).isBetween(540.0, 660.0);
		assertThat(s).allSatisfy(x -> assertThat(x).isLessThan(new BigDecimal("3")));
	}

	@Test
	void chiaLaiTheoBuaDaBat() {
		List<NewFood> foods = List.of(f("LUNCH", COM_GA), f("LUNCH", UC_GA), f("DINNER", COM_TRANG), f("DINNER", UC_GA),
				f("DINNER", TRUNG));
		List<BigDecimal> s = MealPlanPortions.portions(DAY, Set.of("LUNCH", "DINNER"), Map.of(), foods);
		assertThat(kcal(foods, s, null)).isBetween(2160.0, 2640.0);
		double lunch = 2400.0 * 35 / 65;
		assertThat(kcal(foods, s, "LUNCH")).isBetween(lunch * 0.9, lunch * 1.1);
	}

	@Test
	void monGiuLaiDaVuot_monMoiThapNhat() {
		List<NewFood> foods = List.of(f("LUNCH", COM_GA), f("LUNCH", UC_GA));
		List<BigDecimal> s = MealPlanPortions.portions(DAY, ALL, Map.of("LUNCH", new Nutrients(2000, 50, 200, 80)),
				foods);
		assertThat(s).allSatisfy(x -> assertThat(x).isEqualByComparingTo("0.5"));
	}

	@Test
	void cungDauVao_cungKetQua() {
		assertThat(MealPlanPortions.portions(DAY, ALL, Map.of(), CA_NGAY))
				.isEqualTo(MealPlanPortions.portions(DAY, ALL, Map.of(), CA_NGAY));
	}
}
