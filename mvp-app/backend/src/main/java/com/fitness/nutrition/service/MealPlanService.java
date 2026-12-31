package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealPlanContextResponse;
import com.fitness.nutrition.dto.MealPlanContextResponse.DayLineResponse;
import com.fitness.nutrition.dto.MealPlanContextResponse.EntryLineResponse;
import com.fitness.nutrition.dto.MealPlanContextResponse.FoodLineResponse;
import com.fitness.nutrition.dto.MealPlanRequest;
import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.nutrition.dto.MealPlanResponse.DayResponse;
import com.fitness.nutrition.dto.MealPlanResponse.LineResponse;
import com.fitness.nutrition.dto.MealTotalsResponse;
import com.fitness.nutrition.dto.NutritionSettingsResponse;
import com.fitness.nutrition.dto.NutritionTargetResponse;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.entity.MealEntry;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.nutrition.repository.MealEntryRepository;
import com.fitness.nutrition.service.MealPlanPortions.NewFood;
import com.fitness.nutrition.service.MealPlanPortions.Nutrients;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Trợ lý lên thực đơn (design-dinh-duong-v1 §7.3): bối cảnh cho mô hình, kiểm và dựng đề xuất, áp dụng khi người dùng
 * đồng ý. Mô hình chỉ chọn id món; khẩu phần, tổng, mức do code tính.
 */
@Service
public class MealPlanService {

	static final int MAX_DAYS = 7;
	/** Builder chọn: đủ cho một bữa thật, chặn mô hình nhồi cả danh sách món vào một bữa. */
	static final int MAX_NEW_PER_MEAL = 6;
	static final String TOO_LONG = "Mỗi lần tối đa 7 ngày";
	static final String SWEET = "SWEET";
	static final String DRINK = "DRINK";
	static final String FRUIT = "FRUIT";
	static final String MAIN = "MAIN";
	/** Kiểm 12-31: code nhân lên 300 g sầu riêng, 3 quả chuối một bữa cho đủ calo. */
	static final double MAX_FRUIT_SERVINGS = 2;
	static final String CHANGED = "Thực đơn đã thay đổi, nhờ trợ lý lên lại giúp bạn";

	private final MealEntryRepository entries;
	private final FoodRepository foods;
	private final MealService meals;
	private final NutritionSettingsService settings;

	public MealPlanService(MealEntryRepository entries, FoodRepository foods, MealService meals,
			NutritionSettingsService settings) {
		this.entries = entries;
		this.foods = foods;
		this.meals = meals;
		this.settings = settings;
	}

	/** Khoảng ngày từ hôm nay trở đi, tối đa 7 ngày; quá thì cắt và ghi note để trợ lý nói lại. */
	public MealPlanContextResponse context(UUID userId, LocalDate from, LocalDate to, LocalDate today) {
		LocalDate f = from == null || from.isBefore(today) ? today : from;
		LocalDate t = to == null || to.isBefore(f) ? f : to;
		String note = null;
		if (t.isAfter(f.plusDays(MAX_DAYS - 1))) {
			t = f.plusDays(MAX_DAYS - 1);
			note = TOO_LONG;
		}
		NutritionSettingsResponse s = settings.get(userId);
		List<String> blocked = blocked(s);
		List<FoodLineResponse> list = foods.findByActiveTrueOrderByNameVi().stream()
				.filter(food -> !FoodTerms.blocksAny(blocked, food.getNameVi()))
				.map(food -> new FoodLineResponse(food.getId(), food.getNameVi(), food.getPortionLabel(), round(food.getKcal()),
						round(food.getProteinG()), round(food.getCarbG()), round(food.getFatG()), food.getKind()))
				.toList();
		List<DayLineResponse> days = f.datesUntil(t.plusDays(1))
				.map(d -> new DayLineResponse(d, entries.findByUserIdAndEatDateOrderByCreatedAt(userId, d).stream()
						.map(e -> new EntryLineResponse(e.getId(), e.getMeal(), e.getFoodName(), e.getServings(), e.isEaten()))
						.toList()))
				.toList();
		return new MealPlanContextResponse(f, t, note, totals(s.target()), s.meals(), s.avoid(), s.allergies(), list,
				days);
	}

	/** Kiểm theo spec §7.3 bước 3; sai thì MealPlanInvalidException với câu cho mô hình sửa, không có thẻ. */
	public MealPlanResponse propose(UUID userId, MealPlanRequest draft, LocalDate today) {
		NutritionSettingsResponse s = settings.get(userId);
		if (s.target() == null) {
			throw invalid("Chưa có mức ăn: mời người dùng điền Hồ sơ hoặc tự đặt mức ăn");
		}
		if (draft.days() == null || draft.days().isEmpty()) {
			throw invalid("Đề xuất chưa có ngày nào");
		}
		List<String> blocked = blocked(s);
		Set<LocalDate> seen = new HashSet<>();
		List<DayResponse> days = new ArrayList<>();
		// Lỗi "chọn món" của mọi ngày gom lại báo một lần. Eval 12-30: mỗi lần một lỗi thì mô hình sửa chỗ này vấp chỗ
		// khác, gửi lại mấy chục lần.
		List<String> problems = new ArrayList<>();
		Set<UUID> mains = new HashSet<>();
		List<MealPlanRequest.DayRequest> sorted = draft.days().stream()
				.sorted(Comparator.comparing(MealPlanRequest.DayRequest::date, Comparator.nullsFirst(Comparator.naturalOrder())))
				.toList();
		// "Tuần sau": mealPlanContext nhận ngày bắt đầu bất kỳ từ hôm nay, nên 7 ngày tính từ ngày đầu của đề xuất.
		LocalDate first = sorted.get(0).date();
		LocalDate last = first == null ? today : first.plusDays(MAX_DAYS - 1);
		for (MealPlanRequest.DayRequest day : sorted) {
			LocalDate date = day.date();
			if (date == null || date.isBefore(today) || date.isAfter(last)) {
				throw invalid("Ngày " + date + " ngoài khoảng: từ " + today + " trở đi, tối đa " + MAX_DAYS
						+ " ngày liền nhau");
			}
			if (!seen.add(date)) {
				throw invalid("Ngày " + date + " có hai lần, gộp lại một");
			}
			days.add(day(userId, day, s, blocked, problems, mains));
		}
		checkVariety(sorted, days, mains, problems);
		if (!problems.isEmpty()) {
			// Eval 12-30 vòng 8, 11: dặn gửi lại đủ mà mô hình vẫn hay chỉ gửi phần sửa, nên trợ lý ghép với lần này
			// (AssistantTools.merge) và dặn gửi phần sửa cho bớt chữ mô hình phải viết.
			throw new MealPlanInvalidException(String.join("; ", problems) + ". Chỉ gửi lại các bữa cần sửa, mỗi bữa "
					+ "đủ món của bữa đó; app giữ nguyên các ngày, bữa khác của lần gửi này.", true);
		}
		return new MealPlanResponse("PROPOSED", days.get(0).date(), days.get(days.size() - 1).date(),
				!s.allergies().isEmpty(), days);
	}

	/**
	 * Bỏ dòng đề xuất bỏ nếu vẫn còn và chưa ăn (đã xoá hay đã tích ăn thì bỏ qua), thêm món mới chưa ăn. Món đã tắt hay
	 * ngày đã đủ 100 món thì cả lần thất bại: lỗi của MealService.add đánh dấu giao dịch phải quay lui, không ghi gì.
	 */
	@Transactional
	public void apply(UUID userId, MealPlanResponse plan) {
		// Hồ sơ có thể đổi sau khi dựng thẻ (ghi Dị ứng tôm rồi mới bấm đồng ý): kiểm lại như lúc dựng.
		List<String> blocked = blocked(settings.get(userId));
		if (plan.days().stream().flatMap(d -> d.added().stream()).anyMatch(l -> FoodTerms.blocksAny(blocked, l.nameVi()))) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, CHANGED);
		}
		for (DayResponse d : plan.days()) {
			for (LineResponse line : d.removed()) {
				entries.findById(line.entryId())
						.filter(e -> e.getUserId().equals(userId) && e.getEatDate().equals(d.date()) && !e.isEaten())
						.ifPresent(entries::delete);
			}
			if (d.added().isEmpty()) {
				continue;
			}
			try {
				meals.add(userId, d.date(), d.added().stream()
						.map(l -> new MealAddRequest.ItemRequest(l.meal(), l.foodId(), l.servings(), false)).toList());
			} catch (ResponseStatusException e) {
				throw new ResponseStatusException(HttpStatus.CONFLICT, CHANGED);
			}
		}
	}

	private DayResponse day(UUID userId, MealPlanRequest.DayRequest day, NutritionSettingsResponse s, List<String> blocked,
			List<String> problems, Set<UUID> mains) {
		LocalDate date = day.date();
		List<MealEntry> existing = entries.findByUserIdAndEatDateOrderByCreatedAt(userId, date);
		Map<UUID, MealEntry> byId = new HashMap<>();
		existing.forEach(e -> byId.put(e.getId(), e));
		Set<UUID> remove = new LinkedHashSet<>(day.removeEntryIds() == null ? List.of() : day.removeEntryIds());
		List<MealEntry> removed = new ArrayList<>();
		for (UUID id : remove) {
			// Dòng của người khác cũng là "không có": không nói là có tồn tại.
			MealEntry e = byId.get(id);
			if (e == null) {
				throw invalid("Dòng " + id + " không có trong thực đơn ngày " + date);
			}
			if (e.isEaten()) {
				throw invalid("Món " + e.getFoodName() + " ngày " + date + " đã ăn, không bỏ được");
			}
			removed.add(e);
		}
		List<MealEntry> kept = existing.stream().filter(e -> !remove.contains(e.getId())).toList();

		List<Food> picked = new ArrayList<>();
		List<NewFood> newFoods = new ArrayList<>();
		Map<String, Integer> perMeal = new HashMap<>();
		Set<String> chosenMeals = new HashSet<>();
		for (MealPlanRequest.MealRequest m : day.meals() == null ? List.<MealPlanRequest.MealRequest>of() : day.meals()) {
			if (!s.meals().contains(m.meal())) {
				throw invalid("Bữa " + m.meal() + " chưa bật trong Hồ sơ, chỉ dùng " + s.meals());
			}
			List<MealPlanRequest.ItemRequest> list = m.foods() == null ? List.of() : m.foods();
			if (perMeal.merge(m.meal(), list.size(), Integer::sum) > MAX_NEW_PER_MEAL) {
				throw invalid("Mỗi bữa tối đa " + MAX_NEW_PER_MEAL + " món mới");
			}
			for (MealPlanRequest.ItemRequest f : list) {
				Food food = f.foodId() == null ? null : foods.findById(f.foodId()).filter(Food::isActive).orElse(null);
				if (food == null) {
					throw invalid("Món " + f.foodId() + " không có trong danh sách món");
				}
				// Kiểm UI 12-29: ngày đã có món thì mô hình hay gửi lại đúng các món đó, bấm đồng ý là mỗi món thành hai.
				if (kept.stream().anyMatch(e -> e.getMeal().equals(m.meal()) && food.getId().equals(e.getFoodId()))) {
					throw invalid("Món " + food.getNameVi() + " đã có ở bữa " + m.meal() + " ngày " + date
							+ ": món đang có giữ nguyên thì không gửi lại, muốn đổi thì đưa id dòng vào removeEntryIds");
				}
				blocked.stream().filter(t -> FoodTerms.blocks(t, food.getNameVi())).findFirst().ifPresent(t -> {
					throw invalid("Món " + food.getNameVi() + " dính mục " + t + " của người dùng, chọn món khác");
				});
				if (f.fixedServings() != null) {
					try {
						MealService.checkServings(f.fixedServings());
					} catch (ResponseStatusException e) {
						throw invalid("Khẩu phần từ 0,5 đến 10, bước 0,5");
					}
				}
				// Kiểm 12-31: thẻ tuần có bữa tối 3 lon Pepsi, bữa trưa 3 ly trà sữa. Món trợ lý tự chọn theo loại món.
				if (f.fixedServings() == null) {
					chosenMeals.add(m.meal());
					if (MAIN.equals(food.getKind())) {
						mains.add(food.getId());
					}
					if (SWEET.equals(food.getKind())) {
						problems.add("Món " + food.getNameVi() + " bữa " + m.meal() + " ngày " + date + " là đồ ngọt (SWEET): "
								+ "chỉ thêm khi người dùng gọi tên, đổi món khác trong foods");
					}
				}
				BigDecimal fixed = f.fixedServings() == null && DRINK.equals(food.getKind()) ? BigDecimal.ONE
						: f.fixedServings();
				picked.add(food);
				newFoods.add(new NewFood(m.meal(), nutrients(food), fixed,
						FRUIT.equals(food.getKind()) ? MAX_FRUIT_SERVINGS : MealPlanPortions.MAX));
			}
		}
		if (kept.size() + newFoods.size() > MealService.MAX_PER_DAY) {
			throw invalid("Ngày " + date + " đã đủ " + MealService.MAX_PER_DAY + " món, không thêm được");
		}

		checkMainDish(date, chosenMeals, kept, picked, newFoods, problems);
		NutritionTargetResponse t = s.target();
		Map<String, Nutrients> keptByMeal = new HashMap<>();
		kept.forEach(e -> keptByMeal.merge(e.getMeal(), times(e), MealPlanService::plus));
		checkMealSize(date, t.kcal(), Set.copyOf(s.meals()), keptByMeal, picked, newFoods, problems);
		List<BigDecimal> servings = MealPlanPortions.portions(
				new Nutrients(t.kcal(), t.proteinG(), t.carbG(), t.fatG()), Set.copyOf(s.meals()), keptByMeal, newFoods);

		NutrientSum total = new NutrientSum();
		kept.forEach(e -> total.add(e.getServings(), e.getKcal(), e.getProteinG(), e.getCarbG(), e.getFatG()));
		List<LineResponse> added = new ArrayList<>();
		for (int i = 0; i < picked.size(); i++) {
			Food food = picked.get(i);
			BigDecimal n = servings.get(i);
			total.add(n, food.getKcal(), food.getProteinG(), food.getCarbG(), food.getFatG());
			added.add(new LineResponse(null, food.getId(), newFoods.get(i).meal(), food.getNameVi(),
					food.getPortionLabel(), n, food.getKcal(), food.getProteinG(), food.getCarbG(), food.getFatG()));
		}
		return new DayResponse(date, kept.stream().map(MealPlanService::line).toList(), added,
				removed.stream().map(MealPlanService::line).toList(), total.total(), totals(t));
	}

	private static List<String> blocked(NutritionSettingsResponse s) {
		return Stream.concat(s.avoid().stream(), s.allergies().stream()).toList();
	}

	private static MealTotalsResponse totals(NutritionTargetResponse t) {
		return t == null ? null : new MealTotalsResponse(t.kcal(), t.proteinG(), t.carbG(), t.fatG());
	}

	private static LineResponse line(MealEntry e) {
		return new LineResponse(e.getId(), e.getFoodId(), e.getMeal(), e.getFoodName(), e.getPortionLabel(),
				e.getServings(), e.getKcal(), e.getProteinG(), e.getCarbG(), e.getFatG());
	}

	private static Nutrients nutrients(Food f) {
		return new Nutrients(f.getKcal().doubleValue(), f.getProteinG().doubleValue(), f.getCarbG().doubleValue(),
				f.getFatG().doubleValue());
	}

	private static Nutrients times(MealEntry e) {
		double n = e.getServings().doubleValue();
		return new Nutrients(e.getKcal().doubleValue() * n, e.getProteinG().doubleValue() * n,
				e.getCarbG().doubleValue() * n, e.getFatG().doubleValue() * n);
	}

	private static Nutrients plus(Nutrients a, Nutrients b) {
		return new Nutrients(a.kcal() + b.kcal(), a.proteinG() + b.proteinG(), a.carbG() + b.carbG(),
				a.fatG() + b.fatG());
	}

	private static int round(BigDecimal x) {
		return x.setScale(0, RoundingMode.HALF_UP).intValue();
	}

	/**
	 * Bữa sáng, trưa, tối có món trợ lý tự chọn thì phải có một món chính, tính cả món đang có trong bữa: bữa đã có cơm
	 * trắng thì thêm ức gà là đủ. Kiểm 12-31: bữa trưa chỉ trà sữa, bữa sáng chỉ chuối với dưa hấu. Bữa phụ thì không.
	 */
	private void checkMainDish(LocalDate date, Set<String> chosenMeals, List<MealEntry> kept, List<Food> picked,
			List<NewFood> newFoods, List<String> problems) {
		Set<String> withMain = new HashSet<>();
		for (int i = 0; i < picked.size(); i++) {
			if (MAIN.equals(picked.get(i).getKind())) {
				withMain.add(newFoods.get(i).meal());
			}
		}
		Map<UUID, Food> keptFoods = new HashMap<>();
		foods.findAllById(kept.stream().map(MealEntry::getFoodId).filter(java.util.Objects::nonNull).toList())
				.forEach(f -> keptFoods.put(f.getId(), f));
		kept.stream().filter(e -> keptFoods.containsKey(e.getFoodId()) && MAIN.equals(keptFoods.get(e.getFoodId()).getKind()))
				.forEach(e -> withMain.add(e.getMeal()));
		chosenMeals.stream().filter(m -> !"SNACK".equals(m) && !withMain.contains(m)).sorted().forEach(m -> problems.add(
				"Bữa " + m + " ngày " + date + " chưa có món chính (MAIN): thêm một món chính trong foods"));
	}

	/**
	 * Bữa chính có món tự chọn thì một phần mỗi món (món gọi tên theo số người dùng nói) cộng món giữ lại phải đủ một
	 * phần năm calo của bữa: chỉ bắt bữa vô lý như bữa tối chỉ có Nước cam ép (eval 12-30 M01, code tăng lên 3 ly).
	 * Ngưỡng một phần ba thì mô hình vấp hoài, 2 trên 3 lần lên cả tuần bỏ cuộc (eval 12-30 vòng 6). Bữa phụ một quả
	 * chuối là bình thường nên không kiểm; bữa chỉ có món gọi tên cũng không.
	 */
	private static void checkMealSize(LocalDate date, double dayKcal, Set<String> enabled,
			Map<String, Nutrients> keptByMeal, List<Food> picked, List<NewFood> newFoods, List<String> problems) {
		Map<String, Double> base = new HashMap<>();
		Map<String, List<String>> names = new LinkedHashMap<>();
		Set<String> chosen = new HashSet<>();
		for (int i = 0; i < newFoods.size(); i++) {
			NewFood f = newFoods.get(i);
			double n = f.fixedServings() == null ? 1 : f.fixedServings().doubleValue();
			base.merge(f.meal(), f.perServing().kcal() * n, Double::sum);
			names.computeIfAbsent(f.meal(), m -> new ArrayList<>()).add(picked.get(i).getNameVi());
			if (f.fixedServings() == null && !"SNACK".equals(f.meal())) {
				chosen.add(f.meal());
			}
		}
		for (String meal : chosen) {
			double kcal = base.get(meal) + keptByMeal.getOrDefault(meal, new Nutrients(0, 0, 0, 0)).kcal();
			if (kcal < dayKcal * MealPlanPortions.share(meal, enabled) / 5) {
				problems.add("Bữa " + meal + " ngày " + date + " chỉ có " + String.join(", ", names.get(meal))
						+ ", quá ít cho bữa này: thêm món chính trong foods");
			}
		}
	}

	/**
	 * Món chính tự chọn (không giữ khẩu phần) có mặt không quá nửa số ngày của thẻ, làm tròn lên. Eval 12-29: câu dặn đa
	 * dạng không đủ, mô hình lặp Phở bò 5 trên 6 ngày. Món người dùng gọi tên thì không giới hạn. Hai bữa một ngày cùng
	 * món (khoai lang sáng và bữa phụ) thì được: chặn cả chỗ đó thì mô hình vấp hoài (eval 12-30 vòng 7). Món kèm, trái
	 * cây, đồ uống không giới hạn: một quả cam mỗi ngày là bình thường, chặn thì 3 trên 5 thẻ tuần hỏng (eval 12-31).
	 */
	private static void checkVariety(List<MealPlanRequest.DayRequest> sorted, List<DayResponse> days, Set<UUID> mains,
			List<String> problems) {
		Map<UUID, String> names = new HashMap<>();
		days.forEach(d -> d.added().forEach(l -> names.put(l.foodId(), l.nameVi())));
		int max = (sorted.size() + 1) / 2;
		// Mỗi món chính: các bữa có món đó, gom theo ngày, theo thứ tự ngày. Dư thì nêu mọi bữa của các ngày từ ngày thứ
		// max + 1: chỉ nói "đổi bớt" thì mô hình gửi lại y nguyên (eval 12-31); nêu một bữa mà ngày đó món có ở hai bữa
		// thì đổi xong vẫn dư (soát 12-31).
		Map<UUID, List<Set<String>>> seenAt = new HashMap<>();
		for (MealPlanRequest.DayRequest day : sorted) {
			// Set: một bữa có món hai dòng thì chỉ nêu bữa đó một lần (eval 12-31 vòng 8).
			Map<UUID, Set<String>> today = new LinkedHashMap<>();
			for (MealPlanRequest.MealRequest m : day.meals() == null ? List.<MealPlanRequest.MealRequest>of() : day.meals()) {
				for (MealPlanRequest.ItemRequest f : m.foods() == null ? List.<MealPlanRequest.ItemRequest>of() : m.foods()) {
					if (f.fixedServings() == null && mains.contains(f.foodId())) {
						today.computeIfAbsent(f.foodId(), k -> new LinkedHashSet<>()).add("bữa " + m.meal() + " ngày " + day.date());
					}
				}
			}
			today.forEach((id, at) -> seenAt.computeIfAbsent(id, k -> new ArrayList<>()).add(at));
		}
		seenAt.forEach((id, byDay) -> {
			if (byDay.size() > max) {
				problems.add("Món chính " + names.get(id) + " có ở " + byDay.size() + " ngày, tối đa " + max
						+ " ngày trong thẻ " + sorted.size() + " ngày: đổi sang món chính khác ở "
						+ String.join(", ", byDay.subList(max, byDay.size()).stream().flatMap(Set::stream).toList()));
			}
		});
	}

	private static MealPlanInvalidException invalid(String message) {
		return new MealPlanInvalidException(message);
	}
}
