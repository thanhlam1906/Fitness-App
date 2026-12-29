package com.fitness.nutrition.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealEntryResponse;
import com.fitness.nutrition.dto.MealPlanContextResponse;
import com.fitness.nutrition.dto.MealPlanRequest;
import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.nutrition.dto.NutritionPrefsRequest;
import com.fitness.nutrition.dto.NutritionTargetRequest;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.nutrition.repository.MealEntryRepository;
import com.fitness.support.PostgresIntegrationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Trợ lý lên thực đơn (design-dinh-duong-v1 §7.3): bối cảnh, kiểm đề xuất, áp dụng. */
class MealPlanServiceIntegrationTest extends PostgresIntegrationTest {

	private static final LocalDate TODAY = LocalDate.of(2026, 12, 29);

	@Autowired
	private MealPlanService plans;
	@Autowired
	private MealService meals;
	@Autowired
	private NutritionSettingsService settings;
	@Autowired
	private FoodRepository foods;
	@Autowired
	private MealEntryRepository entries;

	/** Tên kèm đuôi ngẫu nhiên: các bài dùng chung DB, tên món là duy nhất. */
	private Food food(String name, String kcal) {
		return foods.save(new Food(name + " " + UUID.randomUUID().toString().substring(0, 8), "1 phần",
				new BigDecimal(kcal), new BigDecimal("20"), new BigDecimal("40"), new BigDecimal("8"), "https://nguon.test"));
	}

	/** Người dùng có mức ăn tự đặt 2.400 calo và Không ăn "Thịt heo". */
	private UUID user() {
		UUID id = newAuthedUser(Role.USER).userId();
		settings.setTarget(id, new NutritionTargetRequest(2400, 150, 67));
		settings.patch(id, new NutritionPrefsRequest(null, List.of("Thịt heo"), null));
		return id;
	}

	private MealEntryResponse entry(UUID user, LocalDate date, Food f, boolean eaten) {
		return meals.add(user, date, List.of(new MealAddRequest.ItemRequest("LUNCH", f.getId(), BigDecimal.ONE, eaten)))
				.get(0);
	}

	private static MealPlanRequest draft(LocalDate date, String meal, List<UUID> add, List<UUID> remove) {
		return new MealPlanRequest(List.of(new MealPlanRequest.DayRequest(date,
				List.of(new MealPlanRequest.MealRequest(meal, add.stream().map(id -> new MealPlanRequest.ItemRequest(id, null)).toList())),
				remove)));
	}

	@Test
	void context_boMonDinhKhongAn() {
		UUID user = user();
		Food pork = food("Cơm chiên thịt heo", "650");
		Food chicken = food("Cơm gà", "600");

		MealPlanContextResponse c = plans.context(user, TODAY, TODAY, TODAY);

		assertThat(c.foods()).extracting(MealPlanContextResponse.FoodLineResponse::id).contains(chicken.getId())
				.doesNotContain(pork.getId());
		assertThat(c.target().kcal()).isEqualTo(2400);
		assertThat(c.avoid()).containsExactly("Thịt heo");
	}

	@Test
	void context_qua7Ngay_cat() {
		MealPlanContextResponse c = plans.context(user(), TODAY, TODAY.plusDays(9), TODAY);

		assertThat(c.to()).isEqualTo(TODAY.plusDays(6));
		assertThat(c.days()).hasSize(7);
		assertThat(c.note()).isEqualTo("Mỗi lần tối đa 7 ngày");
	}

	@Test
	void context_ngayQuaKhu_tuHomNay() {
		MealPlanContextResponse c = plans.context(user(), TODAY.minusDays(3), null, TODAY);

		assertThat(c.from()).isEqualTo(TODAY);
		assertThat(c.to()).isEqualTo(TODAY);
		assertThat(c.note()).isNull();
	}

	@Test
	void context_khongCoMuc_targetNull() {
		assertThat(plans.context(newAuthedUser(Role.USER).userId(), TODAY, TODAY, TODAY).target()).isNull();
	}

	@Test
	void propose_monDinhKhongAn_loi() {
		UUID user = user();
		Food pork = food("Bánh bao nhân thịt heo", "300");
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(pork.getId()), List.of()), TODAY))
				.isInstanceOf(MealPlanInvalidException.class).hasMessageContaining("Thịt heo");
	}

	@Test
	void propose_buaChuaBat_loi() {
		UUID user = user();
		settings.patch(user, new NutritionPrefsRequest(List.of("LUNCH", "DINNER"), null, null));
		Food rice = food("Cơm gà", "600");
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "BREAKFAST", List.of(rice.getId()), List.of()), TODAY))
				.isInstanceOf(MealPlanInvalidException.class);
	}

	@Test
	void propose_ngayNgoaiKhoang_loi() {
		UUID user = user();
		Food rice = food("Cơm gà", "600");
		for (LocalDate d : List.of(TODAY.minusDays(1), TODAY.plusDays(7))) {
			assertThatThrownBy(() -> plans.propose(user, draft(d, "LUNCH", List.of(rice.getId()), List.of()), TODAY))
					.isInstanceOf(MealPlanInvalidException.class);
		}
	}

	/** Kiểm UI 12-29: "lên thực đơn ngày mai" khi ngày đó đã có món, mô hình gửi lại đúng các món đang có. */
	@Test
	void propose_themLaiMonDangCoCungBua_loi() {
		UUID user = user();
		Food rice = food("Cơm gà", "600");
		entry(user, TODAY, rice, false);
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId()), List.of()), TODAY))
				.isInstanceOf(MealPlanInvalidException.class).hasMessageContaining("đã có");
	}

	/** Bỏ dòng đang có rồi thêm lại cùng món (đổi khẩu phần) thì được. */
	@Test
	void propose_boRoiThemLaiCungMon_duoc() {
		UUID user = user();
		Food rice = food("Cơm gà", "600");
		UUID line = entry(user, TODAY, rice, false).id();
		assertThat(plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId()), List.of(line)), TODAY).days())
				.hasSize(1);
	}

	@Test
	void propose_dongDaAn_loi() {
		UUID user = user();
		Food rice = food("Cơm gà", "600");
		UUID eaten = entry(user, TODAY, rice, true).id();
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(), List.of(eaten)), TODAY))
				.isInstanceOf(MealPlanInvalidException.class);
	}

	@Test
	void propose_dongCuaNguoiKhac_loi() {
		UUID user = user();
		Food rice = food("Cơm gà", "600");
		UUID other = entry(user(), TODAY, rice, false).id();
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(), List.of(other)), TODAY))
				.isInstanceOf(MealPlanInvalidException.class);
	}

	@Test
	void propose_qua6MonMotBua_loi() {
		UUID user = user();
		List<UUID> seven = java.util.stream.IntStream.range(0, 7).mapToObj(i -> food("Món " + i, "100").getId()).toList();
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", seven, List.of()), TODAY))
				.isInstanceOf(MealPlanInvalidException.class);
	}

	@Test
	void propose_ngayDu100Mon_loi() {
		UUID user = user();
		Food rice = food("Cơm gà", "600");
		meals.add(user, TODAY,
				Collections.nCopies(100, new MealAddRequest.ItemRequest("LUNCH", rice.getId(), BigDecimal.ONE, false)));
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "DINNER", List.of(rice.getId()), List.of()), TODAY))
				.isInstanceOf(MealPlanInvalidException.class).hasMessageContaining("100");
	}

	@Test
	void propose_hopLe_traThe() {
		UUID user = user();
		Food kept = food("Sữa chua", "100");
		Food dropped = food("Trà sữa", "400");
		entry(user, TODAY, kept, false);
		UUID drop = entry(user, TODAY, dropped, false).id();
		List<UUID> add = List.of(food("Cơm gà", "600").getId(), food("Ức gà", "165").getId(), food("Canh", "80").getId());

		MealPlanResponse p = plans.propose(user, draft(TODAY, "DINNER", add, List.of(drop)), TODAY);

		assertThat(p.status()).isEqualTo("PROPOSED");
		assertThat(p.from()).isEqualTo(TODAY);
		assertThat(p.allergyNote()).isFalse();
		MealPlanResponse.DayResponse d = p.days().get(0);
		assertThat(d.kept()).hasSize(1);
		assertThat(d.removed()).singleElement().satisfies(l -> assertThat(l.entryId()).isEqualTo(drop));
		assertThat(d.added()).hasSize(3).allSatisfy(l -> assertThat(l.entryId()).isNull());
		// Cộng đủ phần lẻ rồi mới làm tròn, như NutrientSum: 1,5 × 165 = 247,5 không bị cắt còn 247 trước khi cộng.
		BigDecimal addedKcal = d.added().stream().map(l -> l.servings().multiply(l.kcal()))
				.reduce(new BigDecimal("100"), BigDecimal::add);
		assertThat(d.total().kcal()).isEqualTo(addedKcal.setScale(0, java.math.RoundingMode.HALF_UP).intValue());
		assertThat(d.target().kcal()).isEqualTo(2400);

		settings.patch(user, new NutritionPrefsRequest(null, null, List.of("Tôm")));
		assertThat(plans.propose(user, draft(TODAY, "DINNER", add, List.of()), TODAY).allergyNote()).isTrue();
	}

	@Test
	void apply_xoaVaThem() {
		UUID user = user();
		UUID drop = entry(user, TODAY, food("Trà sữa", "400"), false).id();
		Food rice = food("Cơm gà", "600");
		MealPlanResponse p = plans.propose(user, draft(TODAY, "DINNER", List.of(rice.getId()), List.of(drop)), TODAY);

		plans.apply(user, p);

		assertThat(entries.findById(drop)).isEmpty();
		assertThat(meals.day(user, TODAY).entries()).singleElement().satisfies(e -> {
			assertThat(e.foodId()).isEqualTo(rice.getId());
			assertThat(e.meal()).isEqualTo("DINNER");
			assertThat(e.eaten()).isFalse();
		});
	}

	@Test
	void apply_dongDaXoaHayDaAn_boQua() {
		UUID user = user();
		UUID gone = entry(user, TODAY, food("Trà sữa", "400"), false).id();
		UUID later = entry(user, TODAY, food("Bánh mì", "350"), false).id();
		MealPlanResponse p = plans.propose(user,
				draft(TODAY, "DINNER", List.of(food("Cơm gà", "600").getId()), List.of(gone, later)), TODAY);
		meals.delete(user, gone);
		meals.patch(user, later, new com.fitness.nutrition.dto.MealPatchRequest(null, null, true));

		plans.apply(user, p);

		assertThat(entries.findById(later)).hasValueSatisfying(e -> assertThat(e.isEaten()).isTrue());
		assertThat(meals.day(user, TODAY).entries()).hasSize(2);
	}
}
