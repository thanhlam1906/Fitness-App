package com.fitness.nutrition.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Khẩu phần cho món mới của thực đơn đề xuất (design-dinh-duong-v1 §7.4). Lớp thuần như NutritionTarget. Mỗi bữa có
 * món mới nhắm phần của nó: mức cả ngày × phần của bữa (chia lại theo các bữa đã bật) − món giữ lại trong bữa. Cộng các
 * bữa lại ra đúng mức spec nêu cho các bữa được xếp; tính riêng từng bữa để không dồn cả ngày vào một bữa (lên cả ngày
 * mà gom chung thì trưa có thể 3 phần cơm gà, tối nửa phần cơm). Ưu tiên calo (cố trong ±10%), rồi đạm, rồi tinh bột
 * và béo.
 */
public final class MealPlanPortions {

	public record Nutrients(double kcal, double proteinG, double carbG, double fatG) {
	}

	/**
	 * fixedServings khác null: code không chỉnh (món người dùng gọi đích danh, đồ uống trợ lý tự chọn). maxServings:
	 * trần khẩu phần của món, trái cây 2 phần (kiểm 12-31: 300 g sầu riêng, 3 quả chuối).
	 */
	public record NewFood(String meal, Nutrients perServing, BigDecimal fixedServings, double maxServings) {

		public NewFood(String meal, Nutrients perServing, BigDecimal fixedServings) {
			this(meal, perServing, fixedServings, MAX);
		}
	}

	static final Map<String, Double> SHARE = Map.of("BREAKFAST", 0.25, "LUNCH", 0.35, "DINNER", 0.30, "SNACK", 0.10);

	private static final double MIN = 0.5;
	static final double MAX = 3;
	private static final double STEP = 0.5;
	private static final int MAX_ROUNDS = 200;
	private static final Nutrients NONE = new Nutrients(0, 0, 0, 0);

	private MealPlanPortions() {
	}

	/** Khẩu phần cho từng món mới, cùng thứ tự với foods. Bữa của món phải nằm trong enabledMeals (người gọi đã kiểm). */
	public static List<BigDecimal> portions(Nutrients dayTarget, Set<String> enabledMeals,
			Map<String, Nutrients> keptByMeal, List<NewFood> foods) {
		Map<String, List<Integer>> byMeal = new LinkedHashMap<>();
		for (int i = 0; i < foods.size(); i++) {
			byMeal.computeIfAbsent(foods.get(i).meal(), m -> new ArrayList<>()).add(i);
		}
		double[] servings = new double[foods.size()];
		byMeal.forEach((meal, idx) -> {
			double share = share(meal, enabledMeals);
			Nutrients kept = keptByMeal.getOrDefault(meal, NONE);
			Nutrients target = new Nutrients(dayTarget.kcal() * share - kept.kcal(),
					dayTarget.proteinG() * share - kept.proteinG(), dayTarget.carbG() * share - kept.carbG(),
					dayTarget.fatG() * share - kept.fatG());
			fit(target, foods, idx, servings);
		});
		List<BigDecimal> out = new ArrayList<>(foods.size());
		for (int i = 0; i < foods.size(); i++) {
			BigDecimal fixed = foods.get(i).fixedServings();
			out.add(fixed != null ? fixed : BigDecimal.valueOf(servings[i]));
		}
		return out;
	}

	/** Phần của một bữa trong cả ngày, chia lại theo các bữa đã bật. */
	static double share(String meal, Set<String> enabledMeals) {
		return SHARE.get(meal) / enabledMeals.stream().mapToDouble(m -> SHARE.getOrDefault(m, 0.0)).sum();
	}

	/**
	 * Bắt đầu 1 phần, mỗi vòng thử mọi bước ±0,5 trên mọi món chỉnh được (giữ từ 0,5 tới trần của món), lấy bước làm cost giảm
	 * nhiều nhất; hoà thì món đứng trước, bước trừ trước bước cộng. Dừng khi không bước nào giảm cost. Món giữ lại đã
	 * vượt phần của bữa thì món mới ở mức thấp nhất.
	 */
	private static void fit(Nutrients target, List<NewFood> foods, List<Integer> idx, double[] s) {
		List<Integer> free = idx.stream().filter(i -> foods.get(i).fixedServings() == null).toList();
		for (int i : idx) {
			s[i] = foods.get(i).fixedServings() != null ? foods.get(i).fixedServings().doubleValue() : 1;
		}
		if (target.kcal() <= 0) {
			free.forEach(i -> s[i] = MIN);
			return;
		}
		double current = cost(sum(foods, idx, s), target);
		for (int round = 0; round < MAX_ROUNDS; round++) {
			int bestFood = -1;
			double bestStep = 0;
			double best = current;
			for (int i : free) {
				for (double step : new double[] { -STEP, STEP }) {
					double next = s[i] + step;
					if (next < MIN || next > foods.get(i).maxServings()) {
						continue;
					}
					s[i] = next;
					double c = cost(sum(foods, idx, s), target);
					s[i] -= step;
					if (c < best) {
						best = c;
						bestFood = i;
						bestStep = step;
					}
				}
			}
			if (bestFood < 0) {
				return;
			}
			s[bestFood] += bestStep;
			current = best;
		}
	}

	private static Nutrients sum(List<NewFood> foods, List<Integer> idx, double[] s) {
		double k = 0, p = 0, c = 0, f = 0;
		for (int i : idx) {
			Nutrients n = foods.get(i).perServing();
			k += n.kcal() * s[i];
			p += n.proteinG() * s[i];
			c += n.carbG() * s[i];
			f += n.fatG() * s[i];
		}
		return new Nutrients(k, p, c, f);
	}

	private static double cost(Nutrients sum, Nutrients t) {
		double k = rel(sum.kcal(), t.kcal());
		return 10 * Math.max(0, k - 0.10) + k + 0.5 * rel(sum.proteinG(), t.proteinG())
				+ 0.25 * (rel(sum.carbG(), t.carbG()) + rel(sum.fatG(), t.fatG()));
	}

	private static double rel(double v, double t) {
		return t <= 0 ? 0 : Math.abs(v - t) / t;
	}
}
