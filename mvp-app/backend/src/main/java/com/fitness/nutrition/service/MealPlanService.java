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
import com.fitness.nutrition.entity.NutritionSettings;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.nutrition.repository.MealEntryRepository;
import com.fitness.nutrition.service.MealPlanPortions.NewFood;
import com.fitness.nutrition.service.MealPlanPortions.Nutrients;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;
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
	static final String SIDE = "SIDE";
	/** Kiểm 12-31: code nhân lên 300 g sầu riêng, 3 quả chuối, Mì phở ăn liền 3 gói một bữa cho đủ calo. */
	static final double MAX_MAIN_FRUIT_SERVINGS = 2;
	/** Món kèm, rau: 1,5 phần là đủ một bữa, thiếu calo thì code thêm món khác thay vì nhân lên 3. */
	static final double MAX_SIDE_SERVINGS = 1.5;
	/** Món chính có đạm dưới tỉ lệ này của calo là món nền, xem staple. */
	static final double STAPLE_PROTEIN_SHARE = 0.10;
	/** Món kèm gợi ý cho bữa chỉ có món nền: trứng, gỏi cuốn trở lên một phần, không đậu hũ chiên một miếng. */
	static final double MIN_SIDE_PROTEIN_G = 6;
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
				.filter(food -> !FoodTerms.blocksAny(blocked, food))
				.map(food -> new FoodLineResponse(food.getId(), food.getNameVi(), food.getPortionLabel(), round(food.getKcal()),
						round(food.getProteinG()), round(food.getCarbG()), round(food.getFatG()), shownKind(food)))
				.toList();
		Map<LocalDate, List<MealEntry>> byDay = new LinkedHashMap<>();
		f.datesUntil(t.plusDays(1)).forEach(d -> byDay.put(d, entries.findByUserIdAndEatDateOrderByCreatedAt(userId, d)));
		Map<UUID, Food> entryFoods = foodsById(byDay.values().stream().flatMap(List::stream).map(MealEntry::getFoodId).toList());
		// Dòng dính Không ăn do code đánh dấu: để mô hình đoán theo tên thì nó để lọt Bánh mì thịt (kiểm 12-31).
		List<DayLineResponse> days = byDay.entrySet().stream()
				.map(d -> new DayLineResponse(d.getKey(), d.getValue().stream()
						.map(e -> new EntryLineResponse(e.getId(), e.getMeal(), e.getFoodName(), e.getServings(), e.isEaten(),
								blocks(blocked, entryFoods.get(e.getFoodId()), e.getFoodName())))
						.toList()))
				.toList();
		return new MealPlanContextResponse(f, t, note, totals(s.target()), s.meals(), s.avoid(), s.allergies(), list,
				days);
	}

	/**
	 * Phần trợ lý biết từ câu hỏi, code ghép dựa vào. wholeDays: ngày người dùng xin cả ngày, ghép mọi bữa đã gửi kể cả
	 * bữa chưa có món tự chọn. skip: món người dùng vừa bỏ khỏi thẻ chờ, khoá là "ngày bữa", không ghép lại vào đó.
	 * same: bữa gửi lại đúng các món của thẻ chờ, để nguyên, không ghép thêm.
	 */
	public record Fill(Set<LocalDate> wholeDays, Map<String, Set<UUID>> skip, Set<String> same) {
		public static final Fill NONE = new Fill(Set.of(), Map.of(), Set.of());
	}

	public MealPlanResponse propose(UUID userId, MealPlanRequest draft, LocalDate today) {
		return propose(userId, draft, today, Fill.NONE);
	}

	/** Kiểm theo spec §7.3 bước 3; sai thì MealPlanInvalidException với câu cho mô hình sửa, không có thẻ. */
	public MealPlanResponse propose(UUID userId, MealPlanRequest draft, LocalDate today, Fill fill) {
		NutritionSettingsResponse s = settings.get(userId);
		if (s.target() == null) {
			throw invalid("Chưa có mức ăn: mời người dùng điền Hồ sơ hoặc tự đặt mức ăn");
		}
		if (draft.days() == null || draft.days().isEmpty()) {
			throw invalid("Đề xuất chưa có ngày nào");
		}
		List<String> blocked = blocked(s);
		// Một lần cho cả đề xuất: trước đây mỗi món một câu findById, 40-100 câu mỗi lần gửi (soát hiệu năng 12-31).
		List<Food> active = foods.findByActiveTrueOrderByNameVi();
		Map<UUID, Food> byId = active.stream().collect(Collectors.toMap(Food::getId, f -> f));
		List<MealPlanRequest.DayRequest> sorted = draft.days().stream()
				.sorted(Comparator.comparing(MealPlanRequest.DayRequest::date, Comparator.nullsFirst(Comparator.naturalOrder())))
				.toList();
		int maxDays = (draft.days().size() + 1) / 2;
		Pool pool = new Pool(blocked, byId, active.stream().filter(f -> !FoodTerms.blocksAny(blocked, f)).toList(),
				draft.days().stream().filter(Objects::nonNull)
						.flatMap(d -> (d.meals() == null ? Stream.<MealPlanRequest.MealRequest>empty() : d.meals().stream())
								.flatMap(m -> m.foods() == null ? Stream.empty() : m.foods().stream())
								.map(MealPlanRequest.ItemRequest::foodId).filter(Objects::nonNull).distinct())
						.collect(Collectors.groupingBy(id -> id, HashMap::new, Collectors.counting())),
				maxDays, mainDays(sorted, byId, maxDays));
		Set<LocalDate> seen = new HashSet<>();
		List<DayResponse> days = new ArrayList<>();
		// Lỗi "chọn món" của mọi ngày gom lại báo một lần. Eval 12-30: mỗi lần một lỗi thì mô hình sửa chỗ này vấp chỗ
		// khác, gửi lại mấy chục lần.
		List<String> problems = new ArrayList<>();
		Set<UUID> mains = new HashSet<>();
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
			days.add(day(userId, day, s, pool, fill, problems, mains));
		}
		checkVariety(sorted, mains, pool, problems);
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
		if (!blockedNames(plan, blocked(settings.get(userId))).isEmpty()) {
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

	/** Tên các món thêm của thẻ dính một trong các mục, theo tên hay nguyên liệu của món. */
	public List<String> blockedNames(MealPlanResponse plan, Collection<String> terms) {
		Map<UUID, Food> byId = foodsById(plan.days().stream().flatMap(d -> d.added().stream()).map(LineResponse::foodId)
				.toList());
		return plan.days().stream().flatMap(d -> d.added().stream())
				.filter(l -> blocks(terms, byId.get(l.foodId()), l.nameVi())).map(LineResponse::nameVi).distinct().toList();
	}

	/** Món đã xoá hẳn hay dòng không gắn món thì chỉ còn tên để so. */
	private static boolean blocks(Collection<String> terms, Food food, String name) {
		return food != null ? FoodTerms.blocksAny(terms, food) : FoodTerms.blocksAny(terms, name);
	}

	private Map<UUID, Food> foodsById(List<UUID> ids) {
		Map<UUID, Food> byId = new HashMap<>();
		foods.findAllById(ids.stream().filter(Objects::nonNull).collect(Collectors.toSet()))
				.forEach(f -> byId.put(f.getId(), f));
		return byId;
	}

	private DayResponse day(UUID userId, MealPlanRequest.DayRequest day, NutritionSettingsResponse s, Pool pool, Fill fill,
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
				Food food = f.foodId() == null ? null : pool.active().get(f.foodId());
				if (food == null) {
					throw invalid("Món " + f.foodId() + " không có trong danh sách món");
				}
				// Kiểm UI 12-29: ngày đã có món thì mô hình hay gửi lại đúng các món đó, bấm đồng ý là mỗi món thành hai.
				if (kept.stream().anyMatch(e -> e.getMeal().equals(m.meal()) && food.getId().equals(e.getFoodId()))) {
					throw invalid("Món " + food.getNameVi() + " đã có ở bữa " + m.meal() + " ngày " + date
							+ ": món đang có giữ nguyên thì không gửi lại, muốn đổi thì đưa id dòng vào drop");
				}
				// Thiết kế: bữa phụ là sữa, trái cây, khoai. Món chính mô hình tự đưa vào (thử 01-01: nửa bánh mì với
				// nửa chả giò) thì bỏ qua, code ghép.
				if (f.fixedServings() == null && "SNACK".equals(m.meal()) && dish(food)) {
					chosenMeals.add(m.meal());
					continue;
				}
				// Eval 12-31 vòng 9: lỗi riêng "chọn món khác" thì mô hình gửi lại y nguyên 4 lần. Gom với lỗi khác, nêu sẵn
				// món cùng loại không dính. Vòng 33: chỉ ghi tên món thì mô hình thay nhầm bữa khác; ghi id (thành mã M…).
				// "thay", không "bỏ": "bỏ M5" dễ làm mô hình đưa mã món vào drop, chỗ bỏ dòng (soát 12-31).
				pool.blocked().stream().filter(t -> FoodTerms.blocks(t, food)).findFirst().ifPresent(t -> problems.add(
						"Bữa " + m.meal() + " ngày " + date + " thay " + food.getId() + " " + food.getNameVi() + " (dính mục "
								+ t + " của người dùng) bằng " + (MAIN.equals(food.getKind()) ? swapFor(date, m.meal(), pool)
										: "món khác trong foods" + pool.examples(other -> other.getKind()
												.equals(food.getKind()) && !SWEET.equals(other.getKind()), date + m.meal()))));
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
					// Món nền (cơm trắng, khoai) ăn hằng ngày được: code cũng ghép thêm chúng, lên lại thẻ gửi lại không vấp.
					if (dish(food)) {
						mains.add(food.getId());
					}
					if (SWEET.equals(food.getKind())) {
						problems.add("Món " + food.getNameVi() + " bữa " + m.meal() + " ngày " + date + " là đồ ngọt (SWEET): "
								+ "chỉ thêm khi người dùng gọi tên, đổi món khác trong foods");
					}
					// Kiểm 12-31: Canh rau xanh nấu thịt làm bữa phụ. ponytail: nhận canh theo chữ đầu tên; admin thêm
					// súp, lẩu thì cần loại món riêng.
					if ("SNACK".equals(m.meal()) && soup(food.getNameVi())) {
						problems.add("Bữa SNACK ngày " + date + " thay " + food.getId() + " " + food.getNameVi()
								+ " (canh ăn với cơm ở bữa chính) bằng trái cây, sữa chua hay đồ uống trong foods");
					}
				}
				picked.add(food);
				newFoods.add(MealPlanFill.newFood(m.meal(), food, f.fixedServings()));
			}
		}
		NutritionTargetResponse t = s.target();
		Nutrients dayTarget = new Nutrients(t.kcal(), t.proteinG(), t.carbG(), t.fatG());
		Map<String, Nutrients> keptByMeal = new HashMap<>();
		kept.forEach(e -> keptByMeal.merge(e.getMeal(), times(e), MealPlanService::plus));
		Map<UUID, Food> keptFoods = foodsById(kept.stream().map(MealEntry::getFoodId).toList());

		// Ghép thêm món cho đủ bữa (design-ghep-bua-v1): mô hình chỉ phải chọn món chính.
		Set<String> toFill = new TreeSet<>(chosenMeals);
		// Bữa gửi kèm danh sách rỗng (lời dặn cho để trống bữa phụ) là xin ghép; ngày có bỏ dòng thì không.
		if (removed.isEmpty()) {
			perMeal.forEach((meal, n) -> {
				if (n == 0) {
					toFill.add(meal);
				}
			});
		}
		// Bữa trên thẻ vừa bị đổi món (kể cả sang món người dùng gọi tên) vẫn phải đủ khung.
		perMeal.keySet().stream().filter(meal -> fill.skip().containsKey(date + " " + meal)).forEach(toFill::add);
		boolean wholeDay = fill.wholeDays().contains(date);
		if (wholeDay) {
			// Xin cả ngày: bữa mô hình quên gửi cũng ghép, bữa đang có món thì bù phần thiếu, bữa đã ăn thì thôi.
			toFill.addAll(perMeal.keySet());
			toFill.addAll(s.meals());
			// Bữa đã ăn mà mô hình không chọn món nào thì không tự bù, kể cả khi gửi danh sách rỗng.
			toFill.removeIf(meal -> perMeal.getOrDefault(meal, 0) == 0
					&& kept.stream().anyMatch(e -> e.isEaten() && e.getMeal().equals(meal)));
		}
		for (String meal : toFill) {
			if (!wholeDay && fill.same().contains(date + " " + meal)) {
				continue;
			}
			List<Food> had = new ArrayList<>();
			List<NewFood> chosen = new ArrayList<>();
			for (int i = 0; i < picked.size(); i++) {
				if (newFoods.get(i).meal().equals(meal)) {
					had.add(picked.get(i));
					chosen.add(newFoods.get(i));
				}
			}
			kept.stream().filter(e -> e.getMeal().equals(meal) && keptFoods.containsKey(e.getFoodId()))
					.forEach(e -> had.add(keptFoods.get(e.getFoodId())));
			Set<UUID> skip = fill.skip().getOrDefault(date + " " + meal, Set.of());
			for (Food f : MealPlanFill.fill(meal, dayTarget, Set.copyOf(s.meals()),
					keptByMeal.getOrDefault(meal, new Nutrients(0, 0, 0, 0)), had, chosen, pool,
					f -> !skip.contains(f.getId()), date)) {
				picked.add(f);
				newFoods.add(MealPlanFill.newFood(meal, f, null));
				chosenMeals.add(meal);
			}
		}
		if (kept.size() + newFoods.size() > MealService.MAX_PER_DAY) {
			throw invalid("Ngày " + date + " đã đủ " + MealService.MAX_PER_DAY + " món, không thêm được");
		}

		Set<String> flagged = checkMainDish(date, chosenMeals, kept, keptFoods, picked, newFoods, pool, problems);
		checkMealSize(date, t.kcal(), Set.copyOf(s.meals()), keptByMeal, picked, newFoods, flagged, problems);
		List<BigDecimal> servings = MealPlanPortions.portions(dayTarget, Set.copyOf(s.meals()), keptByMeal, newFoods);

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
		added.sort(Comparator.comparingInt(l -> Arrays.asList(NutritionSettings.ALL_MEALS).indexOf(l.meal())));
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
	 * Món nền: món chính mà đạm dưới một phần mười calo (cơm trắng, bún gạo, miến, xôi, khoai lang, mì gói). Kiểm 12-31:
	 * Cơm trắng, Miến × 3 ăn một mình. Món chính có đạm (phở, cơm gà, bún chả, bánh cuốn) từ 13% trở lên.
	 */
	static boolean staple(Food f) {
		return MAIN.equals(f.getKind())
				&& f.getProteinG().doubleValue() * 4 < f.getKcal().doubleValue() * STAPLE_PROTEIN_SHARE;
	}

	/** Canh ăn với cơm ở bữa chính, không làm bữa phụ. */
	static boolean soup(String nameVi) {
		return FoodService.fold(nameVi).startsWith("canh ");
	}

	/**
	 * Loại món trợ lý thấy trong bối cảnh: món nền (BASE), canh (SOUP) theo đúng luật code kiểm, xét bằng số thật chứ
	 * không bằng số đã làm tròn (soát 12-31). Eval 12-31 vòng 22: chỉ thấy MAIN, SIDE thì mô hình để cơm trắng một
	 * mình, canh làm bữa phụ, lần gửi đầu vấp 8-16 lỗi.
	 */
	private static String shownKind(Food f) {
		return staple(f) ? "BASE" : soup(f.getNameVi()) ? "SOUP" : f.getKind();
	}

	/** Món chính đứng được một mình trong bữa. */
	private static boolean dish(Food f) {
		return MAIN.equals(f.getKind()) && !staple(f);
	}

	/**
	 * Bữa sáng, trưa, tối có món trợ lý tự chọn thì phải có một món chính, tính cả món đang có trong bữa: bữa đã có cơm
	 * trắng thì thêm ức gà là đủ. Kiểm 12-31: bữa trưa chỉ trà sữa, bữa sáng chỉ chuối với dưa hấu. Món chính chỉ là món
	 * nền thì phải có món kèm. Bữa phụ thì không xét. Trả các bữa đã báo lỗi.
	 */
	private Set<String> checkMainDish(LocalDate date, Set<String> chosenMeals, List<MealEntry> kept,
			Map<UUID, Food> keptFoods, List<Food> picked, List<NewFood> newFoods, Pool pool, List<String> problems) {
		Set<String> flagged = new HashSet<>();
		Map<String, List<Food>> byMeal = new HashMap<>();
		for (int i = 0; i < picked.size(); i++) {
			byMeal.computeIfAbsent(newFoods.get(i).meal(), k -> new ArrayList<>()).add(picked.get(i));
		}
		kept.stream().filter(e -> keptFoods.containsKey(e.getFoodId()))
				.forEach(e -> byMeal.computeIfAbsent(e.getMeal(), k -> new ArrayList<>()).add(keptFoods.get(e.getFoodId())));
		for (String m : new TreeSet<>(chosenMeals)) {
			if ("SNACK".equals(m)) {
				continue;
			}
			List<Food> in = byMeal.getOrDefault(m, List.of());
			List<Food> mainsHere = in.stream().filter(f -> MAIN.equals(f.getKind())).toList();
			if (mainsHere.isEmpty()) {
				problems.add(missingMain(m, date, pool));
				flagged.add(m);
			} else if (mainsHere.stream().allMatch(MealPlanService::staple) && in.stream().noneMatch(f -> SIDE.equals(f.getKind()))) {
				problems.add("Bữa " + m + " ngày " + date + " chỉ có món nền ít đạm ("
						+ String.join(", ", mainsHere.stream().map(Food::getNameVi).toList())
						+ "): thêm một món kèm (SIDE) có đạm trong foods"
						+ pool.examples(MealPlanService::proteinSide, date + m));
				flagged.add(m);
			}
		}
		return flagged;
	}

	/**
	 * Gợi ý món chính có đạm chưa đủ số ngày. Eval 12-31 vòng 14: kiêng thịt heo chỉ còn 5 món như thế, đủ số ngày hết
	 * thì câu lỗi không còn món gợi ý và mô hình gửi mãi; khi đó gợi ý món nền kèm món kèm có đạm.
	 */
	static String missingMain(String meal, LocalDate date, Pool pool) {
		String head = "Bữa " + meal + " ngày " + date + " chưa có món chính (MAIN)";
		Food dish = pool.pick(MealPlanService::dish, date, meal);
		if (dish != null) {
			return head + ": thêm " + dish.getId() + " " + dish.getNameVi();
		}
		Food base = pool.pick(MealPlanService::staple, date, meal);
		return head + ", các món chính có đạm đã đủ số ngày: thêm một món nền"
				+ (base == null ? "" : " " + base.getId() + " " + base.getNameVi()) + ", và một món kèm có đạm (SIDE)"
				+ pool.examples(MealPlanService::proteinSide, date + meal);
	}

	private static boolean proteinSide(Food f) {
		return SIDE.equals(f.getKind()) && f.getProteinG().doubleValue() >= MIN_SIDE_PROTEIN_G;
	}

	/**
	 * Bữa chính có món tự chọn thì một phần mỗi món (món gọi tên theo số người dùng nói) cộng món giữ lại phải đủ một
	 * phần năm calo của bữa: chỉ bắt bữa vô lý như bữa tối chỉ có Nước cam ép (eval 12-30 M01, code tăng lên 3 ly).
	 * Ngưỡng một phần ba thì mô hình vấp hoài, 2 trên 3 lần lên cả tuần bỏ cuộc (eval 12-30 vòng 6). Bữa phụ một quả
	 * chuối là bình thường nên không kiểm; bữa chỉ có món gọi tên cũng không. Bữa đã báo thiếu món chính, thiếu món kèm
	 * thì thôi: báo hai lần một bữa làm câu lỗi dài gấp đôi (eval 12-31 vòng 14).
	 */
	private static void checkMealSize(LocalDate date, double dayKcal, Set<String> enabled,
			Map<String, Nutrients> keptByMeal, List<Food> picked, List<NewFood> newFoods, Set<String> flagged,
			List<String> problems) {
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
		chosen.removeAll(flagged);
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
	static void checkVariety(List<MealPlanRequest.DayRequest> sorted, Set<UUID> mains, Pool pool, List<String> problems) {
		int max = (sorted.size() + 1) / 2;
		// Mỗi món chính: các bữa có món đó, gom theo ngày, theo thứ tự ngày. Dư thì nêu mọi bữa của các ngày từ ngày thứ
		// max + 1: chỉ nói "đổi bớt" thì mô hình gửi lại y nguyên (eval 12-31); nêu một bữa mà ngày đó món có ở hai bữa
		// thì đổi xong vẫn dư (soát 12-31).
		Map<UUID, LinkedHashMap<LocalDate, Set<String>>> seenAt = new LinkedHashMap<>();
		for (MealPlanRequest.DayRequest day : sorted) {
			for (MealPlanRequest.MealRequest m : day.meals() == null ? List.<MealPlanRequest.MealRequest>of() : day.meals()) {
				for (MealPlanRequest.ItemRequest f : m.foods() == null ? List.<MealPlanRequest.ItemRequest>of() : m.foods()) {
					// Món chính ở bữa phụ đã bị bỏ qua lúc dựng ngày, không đếm.
					if (f.fixedServings() == null && mains.contains(f.foodId())
							&& !("SNACK".equals(m.meal()) && dish(pool.active().get(f.foodId())))) {
						// Set: một bữa có món hai dòng thì chỉ nêu bữa đó một lần (eval 12-31 vòng 8).
						seenAt.computeIfAbsent(f.foodId(), k -> new LinkedHashMap<>())
								.computeIfAbsent(day.date(), k -> new LinkedHashSet<>()).add(m.meal());
					}
				}
			}
		}
		seenAt.forEach((id, byDay) -> {
			if (byDay.size() > max) {
				String name = pool.active().get(id).getNameVi();
				List<String> swaps = new ArrayList<>();
				// "bỏ": chỉ ghi "đổi sang" thì mô hình thêm món mới mà giữ món cũ, Cơm trắng vẫn đủ 7 ngày, cùng lỗi lặp tới
				// hết giờ (eval 12-31 vòng 29).
				byDay.entrySet().stream().skip(max).forEach(e -> e.getValue().forEach(meal -> swaps.add("bữa " + meal
						+ " ngày " + e.getKey() + " bỏ " + name + " đổi sang " + swapFor(e.getKey(), meal, pool))));
				problems.add("Món chính " + name + " có ở " + byDay.size() + " ngày, tối đa "
						+ max + " ngày trong thẻ " + sorted.size() + " ngày: " + String.join(", ", swaps));
			}
		});
	}

	/** Món chính thay cho một bữa; hết món chính có đạm thì món nền kèm món kèm có đạm. */
	private static String swapFor(LocalDate date, String meal, Pool pool) {
		// Món chính ở bữa phụ (khoai lang): đổi sang món chính khác là bữa phụ một tô phở (soát 12-31).
		if ("SNACK".equals(meal)) {
			return "trái cây, đồ uống hay món kèm trong foods";
		}
		Food dish = pool.pick(MealPlanService::dish, date, meal);
		if (dish != null) {
			return dish.getId() + " " + dish.getNameVi();
		}
		Food base = pool.pick(MealPlanService::staple, date, meal);
		return "một món nền" + (base == null ? "" : " " + base.getId() + " " + base.getNameVi())
				+ " kèm một món kèm có đạm (SIDE)" + pool.examples(MealPlanService::proteinSide, date + meal);
	}

	/**
	 * Ngày mỗi món chính tự chọn có trong đề xuất, giữ tối đa max ngày đầu: món thay trong câu lỗi đếm theo đây rồi cộng
	 * dần các món đã gợi ý.
	 */
	static Map<UUID, Set<LocalDate>> mainDays(List<MealPlanRequest.DayRequest> sorted, Map<UUID, Food> active, int max) {
		Map<UUID, Set<LocalDate>> days = new HashMap<>();
		for (MealPlanRequest.DayRequest day : sorted) {
			for (MealPlanRequest.MealRequest m : day.date() == null || day.meals() == null
					? List.<MealPlanRequest.MealRequest>of() : day.meals()) {
				for (MealPlanRequest.ItemRequest f : m.foods() == null ? List.<MealPlanRequest.ItemRequest>of() : m.foods()) {
					Food food = f.foodId() == null ? null : active.get(f.foodId());
					if (f.fixedServings() == null && food != null && MAIN.equals(food.getKind())) {
						Set<LocalDate> at = days.computeIfAbsent(food.getId(), k -> new HashSet<>());
						if (at.size() < max) {
							at.add(day.date());
						}
					}
				}
			}
		}
		return days;
	}

	private static MealPlanInvalidException invalid(String message) {
		return new MealPlanInvalidException(message);
	}

	/**
	 * active: mọi món đang bật theo id, kể cả món dính Không ăn để báo đúng mục. foods: món được chọn (đang bật, không
	 * dính Không ăn, Dị ứng). uses: số ngày mỗi món có trong đề xuất. maxDays: số ngày tối đa của một món chính. kept:
	 * ngày mỗi món chính đang có (mainDays) cộng các món đã gợi ý, đổi dần khi dựng câu lỗi. Câu lỗi nêu sẵn món thay từ foods: eval 12-31, lỗi chỉ nói "thêm một món chính" thì mô hình gửi lại y nguyên tới lúc hết giờ.
	 */
	record Pool(List<String> blocked, Map<UUID, Food> active, List<Food> foods, Map<UUID, Long> uses, int maxDays,
			Map<UUID, Set<LocalDate>> kept) {

		/**
		 * Món ghép thêm: ít dùng nhất trong thẻ trước, xoay theo ngày và bữa, để các ngày khác nhau. Không đếm vào số ngày
		 * của món chính. Không có thì null.
		 */
		Food side(Predicate<Food> fits, LocalDate date, String meal) {
			String seed = date + meal;
			Food f = foods.stream().filter(fits).min(Comparator.comparingLong((Food o) -> uses.getOrDefault(o.getId(), 0L))
					.thenComparingInt(o -> (o.getNameVi() + seed).hashCode())).orElse(null);
			if (f != null) {
				uses.merge(f.getId(), 1L, Long::sum);
			}
			return f;
		}

		/** Ba món hợp; ít có trong đề xuất nhất trước, xoay theo seed (ngày và bữa) để các bữa không cùng một gợi ý. */
		String examples(Predicate<Food> fits, String seed) {
			List<String> picked = foods.stream().filter(fits)
					.sorted(Comparator.comparingLong((Food f) -> uses.getOrDefault(f.getId(), 0L))
							.thenComparingInt(f -> (f.getId() + seed).hashCode()))
					.limit(3).map(f -> f.getId() + " " + f.getNameVi()).toList();
			return picked.isEmpty() ? "" : ", ví dụ " + String.join(", ", picked);
		}

		/**
		 * Một món hợp cho bữa meal ngày date mà không món chính nào quá maxDays ngày: món chưa có trong ngày đó, ít ngày
		 * nhất trước; hết thì món đã có trong ngày đó (không thêm ngày); không có thì null. Món chọn được ghi vào kept:
		 * gợi ý riêng từng chỗ thì hai chỗ cùng được gợi ý một món, đổi xong món đó lại dư, mô hình đổi qua đổi lại tới
		 * lúc hết giờ (eval 12-31 vòng 20, 25; soát 12-31).
		 */
		Food pick(Predicate<Food> fits, LocalDate date, String meal) {
			String seed = date + meal;
			Comparator<Food> fewest = Comparator.comparingInt((Food f) -> kept.getOrDefault(f.getId(), Set.of()).size())
					.thenComparingInt(f -> (f.getNameVi() + seed).hashCode());
			Predicate<Food> sameDay = f -> kept.getOrDefault(f.getId(), Set.of()).contains(date);
			Food f = foods.stream().filter(fits).filter(sameDay.negate()
					.and(o -> kept.getOrDefault(o.getId(), Set.of()).size() < maxDays)).min(fewest)
					.or(() -> foods.stream().filter(fits).filter(sameDay).min(fewest)).orElse(null);
			if (f != null) {
				kept.computeIfAbsent(f.getId(), k -> new HashSet<>()).add(date);
			}
			return f;
		}
	}
}
