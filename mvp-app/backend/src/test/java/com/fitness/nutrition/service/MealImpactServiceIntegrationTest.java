package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.support.PostgresIntegrationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Thẻ ảnh hưởng (design-thuc-don-v1 §8.2): "trước" là Dự kiến cả ngày, "sau" cộng thêm món đang hỏi. */
class MealImpactServiceIntegrationTest extends PostgresIntegrationTest {

	private static final LocalDate DAY = LocalDate.of(2026, 12, 1);

	@Autowired
	private MealImpactService impacts;
	@Autowired
	private MealService meals;
	@Autowired
	private FoodRepository foods;

	private Food food(String name, String kcal) {
		return foods.save(new Food(name + " " + UUID.randomUUID(), "1 tô", new BigDecimal(kcal), BigDecimal.TEN,
				BigDecimal.TEN, BigDecimal.ONE, "https://nguon.test"));
	}

	@Test
	void truocSau_congDungKhauPhan() {
		UUID user = newAuthedUser(Role.USER).userId();
		Food rice = food("Cơm tấm", "600");
		meals.add(user, DAY, List.of(new MealAddRequest.ItemRequest("LUNCH", rice.getId(), new BigDecimal("2"), true)));
		Food pho = food("Phở bò", "450");

		MealImpactResponse r = impacts.impact(user, DAY, List.of(pho), List.of(new BigDecimal("2")), List.of());

		assertThat(r.before().kcal()).isEqualTo(1200);
		assertThat(r.after().kcal()).isEqualTo(2100);
		assertThat(r.items()).singleElement().satisfies(i -> {
			assertThat(i.foodId()).isEqualTo(pho.getId());
			assertThat(i.servings()).isEqualByComparingTo("2");
			assertThat(i.kcal()).isEqualByComparingTo("450");
		});
		assertThat(r.loggedMeal()).isNull();
	}

	@Test
	void khongCoHoSo_targetNull() {
		MealImpactResponse r = impacts.impact(newAuthedUser(Role.USER).userId(), DAY, List.of(food("Xôi", "300")),
				List.of(BigDecimal.ONE), List.of("Bánh pía"));

		assertThat(r.target()).isNull();
		assertThat(r.unknownNames()).containsExactly("Bánh pía");
		assertThat(r.after().kcal()).isEqualTo(300);
	}
}
