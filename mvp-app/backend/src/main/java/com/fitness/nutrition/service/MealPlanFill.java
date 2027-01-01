package com.fitness.nutrition.service;

import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.service.MealPlanPortions.NewFood;
import com.fitness.nutrition.service.MealPlanPortions.Nutrients;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Ghép thêm món cho đủ một bữa (design-ghep-bua-v1): mô hình chọn món chính, code thêm đạm, rau, trái cây, sữa theo khung
 * của bữa, còn thiếu calo thì thêm cơm hay khoai. Lớp thuần: cùng đầu vào ra cùng kết quả.
 */
final class MealPlanFill {

	/** Bữa sau khi chia khẩu phần còn dưới mức này của phần mình thì thêm món bù. */
	static final double ENOUGH = 0.95;
	/** Trên mức này thì bỏ bớt món code thêm. */
	private static final double OVER = 1.08;
	/** Món chính có đạm dưới phần này của đạm bữa thì thêm một món đạm. */
	private static final double DISH_PROTEIN_SHARE = 0.6;

	private MealPlanFill() {
	}

	/**
	 * Món thêm cho bữa meal. had: món đang có trong bữa và món mô hình đã chọn; chosen: khẩu phần tương ứng của các món
	 * mô hình chọn (để tính thử). pool chỉ có món đang bật, không dính Không ăn, Dị ứng.
	 */
	static List<Food> fill(String meal, Nutrients day, Set<String> enabled, Nutrients kept, List<Food> had,
			List<NewFood> chosen, MealPlanService.Pool pool, Predicate<Food> allowed, LocalDate date) {
		double share = MealPlanPortions.share(meal, enabled);
		double kcal = day.kcal() * share;
		if (kcal - kept.kcal() <= 0) {
			return List.of();
		}
		List<Food> added = new ArrayList<>();
		List<Food> all = new ArrayList<>(had);
		List<NewFood> foods = new ArrayList<>(chosen);
		Adder add = (role) -> {
			if (foods.size() >= MealPlanService.MAX_NEW_PER_MEAL) {
				return;
			}
			Food f = pool.side(role.and(allowed).and(o -> !MealPlanService.SWEET.equals(o.getKind())
					&& all.stream().noneMatch(x -> x.getId().equals(o.getId()))), date, meal);
			if (f != null) {
				take(f, meal, all, added, foods);
			}
		};

		boolean snack = "SNACK".equals(meal);
		if (!snack) {
			if (all.stream().noneMatch(f -> MealPlanService.MAIN.equals(f.getKind())) && foods.size() < MealPlanService.MAX_NEW_PER_MEAL) {
				Food dish = pool.pick(allowed.and(MealPlanFill::dish), date, meal);
				Food main = dish != null ? dish : pool.side(allowed.and(MealPlanService::staple), date, meal);
				if (main != null) {
					take(main, meal, all, added, foods);
				}
			}
			double protein = all.stream().filter(f -> MealPlanService.MAIN.equals(f.getKind()))
					.mapToDouble(f -> f.getProteinG().doubleValue()).sum();
			if (protein < day.proteinG() * share * DISH_PROTEIN_SHARE && all.stream().noneMatch(MealPlanFill::protein)) {
				add.add(MealPlanFill::protein);
				// Ăn chay: đậu hũ dưới 6 g đạm vẫn là món kèm của bữa món nền (checkMainDish chỉ đòi có SIDE).
				if (all.stream().noneMatch(MealPlanFill::side)) {
					add.add(f -> side(f) && !MealPlanService.soup(f.getNameVi()));
				}
			}
		}
		if ("BREAKFAST".equals(meal) || snack) {
			if (all.stream().noneMatch(MealPlanFill::dairy)) {
				add.add(MealPlanFill::dairy);
			}
		} else if (all.stream().noneMatch(MealPlanFill::vegetable)) {
			add.add(MealPlanFill::vegetable);
		}
		if (!"BREAKFAST".equals(meal) && all.stream().noneMatch(MealPlanFill::fruit)) {
			add.add(MealPlanFill::fruit);
		}

		// Món chính đã là cơm (cơm gà, cơm chiên) thì không kèm thêm cơm.
		Predicate<Food> starch = all.stream().anyMatch(f -> dish(f) && rice(f)) ? MealPlanFill::potato
				: MealPlanFill::riceOrPotato;
		List<Predicate<Food>> fillers = "BREAKFAST".equals(meal)
				? List.of(MealPlanFill::fruit, starch)
				: snack ? List.of(MealPlanFill::potato) : List.of(starch, MealPlanFill::dairy);
		for (Predicate<Food> filler : fillers) {
			if (kcalOf(meal, day, enabled, kept, foods) >= kcal * ENOUGH) {
				break;
			}
			add.add(filler);
		}
		trim(meal, day, enabled, kept, all, added, foods, kcal);
		return added;
	}

	/**
	 * Món nào cũng ít nhất nửa phần nên bữa nhỏ mà đủ khung có thể dư xa: bỏ bớt món code thêm (giữ món bữa phải có),
	 * mỗi lần bỏ món đưa bữa về sát mức nhất. all: mọi món của bữa, kể cả added.
	 */
	private static void trim(String meal, Nutrients day, Set<String> enabled, Nutrients kept, List<Food> all,
			List<Food> added, List<NewFood> foods, double kcal) {
		double now = kcalOf(meal, day, enabled, kept, foods);
		while (now > kcal * OVER) {
			int best = -1;
			double bestKcal = now;
			for (int i = 0; i < added.size(); i++) {
				if (!"SNACK".equals(meal) && needed(added.get(i), all)) {
					continue;
				}
				// Món code thêm nằm cuối danh sách khẩu phần, cùng thứ tự với added.
				List<NewFood> without = new ArrayList<>(foods);
				without.remove(foods.size() - added.size() + i);
				double c = kcalOf(meal, day, enabled, kept, without);
				if (Math.abs(c - kcal) < Math.abs(bestKcal - kcal)) {
					best = i;
					bestKcal = c;
				}
			}
			if (best < 0) {
				return;
			}
			foods.remove(foods.size() - added.size() + best);
			all.remove(added.remove(best));
			now = bestKcal;
		}
	}

	/** Bữa chính phải còn món chính, và món kèm khi món chính chỉ là món nền (checkMainDish). */
	private static boolean needed(Food f, List<Food> all) {
		if (MealPlanService.MAIN.equals(f.getKind())) {
			return dish(f) || all.stream().filter(x -> MealPlanService.MAIN.equals(x.getKind())).count() == 1;
		}
		return side(f) && all.stream().filter(MealPlanFill::side).count() == 1
				&& all.stream().noneMatch(MealPlanFill::dish);
	}

	/** Khẩu phần tối đa và cố định của một món trợ lý hay code chọn. */
	static NewFood newFood(String meal, Food f, BigDecimal fixed) {
		Nutrients n = new Nutrients(f.getKcal().doubleValue(), f.getProteinG().doubleValue(), f.getCarbG().doubleValue(),
				f.getFatG().doubleValue());
		BigDecimal servings = fixed == null && MealPlanService.DRINK.equals(f.getKind()) ? BigDecimal.ONE : fixed;
		boolean big = MealPlanService.MAIN.equals(f.getKind()) || MealPlanService.FRUIT.equals(f.getKind());
		double max = big ? MealPlanService.MAX_MAIN_FRUIT_SERVINGS : MealPlanService.MAX_SIDE_SERVINGS;
		return new NewFood(meal, n, servings, max);
	}

	private static void take(Food f, String meal, List<Food> all, List<Food> added, List<NewFood> foods) {
		all.add(f);
		added.add(f);
		foods.add(newFood(meal, f, null));
	}

	private static double kcalOf(String meal, Nutrients day, Set<String> enabled, Nutrients kept, List<NewFood> foods) {
		List<BigDecimal> servings = MealPlanPortions.portions(day, enabled, Map.of(meal, kept), foods);
		double kcal = kept.kcal();
		for (int i = 0; i < foods.size(); i++) {
			kcal += foods.get(i).perServing().kcal() * servings.get(i).doubleValue();
		}
		return kcal;
	}

	private static boolean dish(Food f) {
		return MealPlanService.MAIN.equals(f.getKind()) && !MealPlanService.staple(f);
	}

	// ponytail: nhận sữa theo chữ đầu tên (Sữa tươi, Sữa đậu nành, Sữa chua); admin thêm phô mai thì cần loại món riêng.
	private static boolean dairy(Food f) {
		return FoodService.fold(f.getNameVi()).startsWith("sua ")
				&& f.getProteinG().doubleValue() >= MealPlanService.MIN_SIDE_PROTEIN_G;
	}

	private static boolean protein(Food f) {
		return MealPlanService.SIDE.equals(f.getKind()) && !dairy(f) && !MealPlanService.soup(f.getNameVi())
				&& f.getProteinG().doubleValue() >= MealPlanService.MIN_SIDE_PROTEIN_G;
	}

	private static boolean vegetable(Food f) {
		return "VEG".equals(f.getKind()) || MealPlanService.soup(f.getNameVi());
	}

	private static boolean fruit(Food f) {
		return MealPlanService.FRUIT.equals(f.getKind());
	}

	private static boolean side(Food f) {
		return MealPlanService.SIDE.equals(f.getKind());
	}

	// ponytail: nhận khoai, cơm theo chữ đầu tên, như sữa và canh. Bún, miến, mì ăn liền không làm món bù.
	private static boolean potato(Food f) {
		return MealPlanService.staple(f) && FoodService.fold(f.getNameVi()).startsWith("khoai ");
	}

	private static boolean rice(Food f) {
		return FoodService.fold(f.getNameVi()).startsWith("com ");
	}

	private static boolean riceOrPotato(Food f) {
		return potato(f) || MealPlanService.staple(f) && rice(f);
	}

	private interface Adder {
		void add(Predicate<Food> role);
	}
}
