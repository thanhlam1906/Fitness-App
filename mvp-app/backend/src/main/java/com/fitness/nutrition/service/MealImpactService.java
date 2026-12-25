package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.dto.MealTotalsResponse;
import com.fitness.nutrition.entity.Food;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/** "Ăn thêm món này thì cả ngày thành bao nhiêu" (design-thuc-don-v1 §8.2). Chỉ tính, không ghi gì. */
@Service
public class MealImpactService {

	private final MealService meals;
	private final NutritionService nutrition;

	public MealImpactService(MealService meals, NutritionService nutrition) {
		this.meals = meals;
		this.nutrition = nutrition;
	}

	/** `servings[i]` là khẩu phần của `foods[i]`. "Trước" = Dự kiến cả ngày đang có; "sau" = trước + các món. */
	public MealImpactResponse impact(UUID userId, LocalDate date, List<Food> foods, List<BigDecimal> servings,
			List<String> unknownNames) {
		MealTotalsResponse before = meals.planned(userId, date);
		NutrientSum after = NutrientSum.from(before);
		List<MealImpactResponse.ItemResponse> items = new ArrayList<>();
		for (int i = 0; i < foods.size(); i++) {
			Food f = foods.get(i);
			BigDecimal s = servings.get(i);
			after.add(s, f.getKcal(), f.getProteinG(), f.getCarbG(), f.getFatG());
			items.add(new MealImpactResponse.ItemResponse(f.getId(), f.getNameVi(), f.getPortionLabel(), s, f.getKcal(),
					f.getProteinG(), f.getCarbG(), f.getFatG()));
		}
		return new MealImpactResponse(date, items, before, after.total(), nutrition.target(userId).orElse(null), null,
				List.copyOf(unknownNames), null);
	}

	/** Gộp món vừa tra vào thẻ đã có. Tra lại món đã có thì lấy khẩu phần lần sau, không thành hai dòng. */
	public MealImpactResponse merge(MealImpactResponse shown, MealImpactResponse added) {
		List<MealImpactResponse.ItemResponse> items = new ArrayList<>(shown.items());
		for (MealImpactResponse.ItemResponse it : added.items()) {
			items.removeIf(old -> old.foodId().equals(it.foodId()));
			items.add(it);
		}
		NutrientSum after = NutrientSum.from(shown.before());
		items.forEach(i -> after.add(i.servings(), i.kcal(), i.proteinG(), i.carbG(), i.fatG()));
		return new MealImpactResponse(shown.date(), items, shown.before(), after.total(), shown.target(), null,
				shown.unknownNames(), null);
	}
}
