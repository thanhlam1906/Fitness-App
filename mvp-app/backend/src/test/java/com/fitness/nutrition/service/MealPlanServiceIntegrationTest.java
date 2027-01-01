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
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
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

	private Food food(String name, String kcal, String kind) {
		return foods.save(new Food(name + " " + UUID.randomUUID().toString().substring(0, 8), "1 phần",
				new BigDecimal(kcal), new BigDecimal("20"), new BigDecimal("40"), new BigDecimal("8"), "https://nguon.test",
				kind));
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
		Food pho = food("Phở bò", "450");
		assertThatThrownBy(() -> plans.propose(user, draft(TODAY.minusDays(1), "LUNCH", List.of(rice.getId()), List.of()),
				TODAY)).isInstanceOf(MealPlanInvalidException.class);
		// Hôm nay tới hôm nay + 7 là 8 ngày.
		assertThatThrownBy(() -> plans.propose(user, twoDays(TODAY, rice, TODAY.plusDays(7), pho), TODAY))
				.isInstanceOf(MealPlanInvalidException.class);
	}

	/** Soát cuối: "tuần sau" thì mealPlanContext nhận ngày bắt đầu bất kỳ, propose phải nhận 7 ngày từ ngày đầu. */
	@Test
	void propose_tuanSau_duoc() {
		UUID user = user();
		MealPlanRequest d = twoDays(TODAY.plusDays(5), food("Cơm gà", "600"), TODAY.plusDays(11), food("Phở bò", "450"));

		assertThat(plans.propose(user, d, TODAY).days()).hasSize(2);
	}

	private static MealPlanRequest twoDays(LocalDate a, Food fa, LocalDate b, Food fb) {
		return new MealPlanRequest(List.of(
				new MealPlanRequest.DayRequest(a, List.of(new MealPlanRequest.MealRequest("LUNCH",
						List.of(new MealPlanRequest.ItemRequest(fa.getId(), null)))), List.of()),
				new MealPlanRequest.DayRequest(b, List.of(new MealPlanRequest.MealRequest("LUNCH",
						List.of(new MealPlanRequest.ItemRequest(fb.getId(), null)))), List.of())));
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

	private static MealPlanRequest.DayRequest lunch(LocalDate date, UUID food, BigDecimal fixed) {
		return new MealPlanRequest.DayRequest(date, List.of(new MealPlanRequest.MealRequest("LUNCH",
				List.of(new MealPlanRequest.ItemRequest(food, fixed)))), List.of());
	}

	/** Eval 12-29 M01: Bún chả 4 trên 6 ngày, Phở bò 5 trên 6 ngày dù câu dặn đã đòi đa dạng. */
	@Test
	void propose_motMonQuaNuaSoNgay_loi() {
		UUID user = user();
		Food pho = food("Phở bò", "450");
		MealPlanRequest d = new MealPlanRequest(List.of(lunch(TODAY, pho.getId(), null),
				lunch(TODAY.plusDays(1), pho.getId(), null), lunch(TODAY.plusDays(2), pho.getId(), null)));

		assertThatThrownBy(() -> plans.propose(user, d, TODAY)).isInstanceOf(MealPlanInvalidException.class)
				.hasMessageContaining(pho.getNameVi()).hasMessageContaining("tối đa 2 ngày")
				// Eval 12-31: chỉ nói "đổi bớt" thì mô hình gửi lại y nguyên. Nêu đúng bữa cần đổi, giữ các ngày đầu.
				.hasMessageContaining("bữa LUNCH ngày " + TODAY.plusDays(2) + " bỏ " + pho.getNameVi() + " đổi sang")
				.hasMessageNotContaining("bữa LUNCH ngày " + TODAY.plusDays(1));
	}

	/** Ngày dư có món chính ở hai bữa: nêu cả hai, đổi một bữa thì ngày đó vẫn còn món nên lỗi lặp lại. */
	@Test
	void propose_monChinhQuaNua_haiBuaMotNgay_neuCaHai() {
		UUID user = user();
		Food pho = food("Phở bò", "450");
		LocalDate third = TODAY.plusDays(2);
		MealPlanRequest d = new MealPlanRequest(List.of(lunch(TODAY, pho.getId(), null),
				lunch(TODAY.plusDays(1), pho.getId(), null),
				new MealPlanRequest.DayRequest(third, List.of(
						new MealPlanRequest.MealRequest("LUNCH", List.of(new MealPlanRequest.ItemRequest(pho.getId(), null))),
						new MealPlanRequest.MealRequest("DINNER", List.of(new MealPlanRequest.ItemRequest(pho.getId(), null)))),
						List.of())));

		assertThatThrownBy(() -> plans.propose(user, d, TODAY)).isInstanceOf(MealPlanInvalidException.class)
				.hasMessageContaining("bữa LUNCH ngày " + third).hasMessageContaining("bữa DINNER ngày " + third);
	}

	/** Eval 12-31: chặn cam, đậu hũ, canh quá nửa tuần thì 3 trên 5 thẻ tuần hỏng. Món kèm, trái cây ăn hằng ngày được. */
	@Test
	void propose_monKemTraiCayLapMoiNgay_duoc() {
		UUID user = user();
		Food tofu = food("Đậu hũ chiên", "150", "SIDE");
		Food orange = food("Cam", "60", "FRUIT");
		List<Food> mains = List.of(food("Phở bò", "450"), food("Cơm gà", "600"), food("Bún chả", "500"));
		List<MealPlanRequest.DayRequest> days = new java.util.ArrayList<>();
		for (int i = 0; i < 3; i++) {
			days.add(new MealPlanRequest.DayRequest(TODAY.plusDays(i), List.of(
					new MealPlanRequest.MealRequest("LUNCH", List.of(new MealPlanRequest.ItemRequest(mains.get(i).getId(), null),
							new MealPlanRequest.ItemRequest(tofu.getId(), null))),
					new MealPlanRequest.MealRequest("SNACK", List.of(new MealPlanRequest.ItemRequest(orange.getId(), null)))),
					List.of()));
		}

		assertThat(plans.propose(user, new MealPlanRequest(days), TODAY).days()).hasSize(3);
	}

	@Test
	void propose_motMonNuaSoNgay_duoc() {
		UUID user = user();
		Food pho = food("Phở bò", "450");
		Food rice = food("Cơm gà", "600");
		MealPlanRequest d = new MealPlanRequest(List.of(lunch(TODAY, pho.getId(), null),
				lunch(TODAY.plusDays(1), rice.getId(), null), lunch(TODAY.plusDays(2), pho.getId(), null)));

		assertThat(plans.propose(user, d, TODAY).days()).hasSize(3);
	}

	/**
	 * Khoai lang ở bữa sáng lẫn bữa phụ là bình thường. Eval 12-30 vòng 7: chặn món hai lần một ngày thì mô hình vấp 3
	 * lần liền không sửa được. Chỉ tính một ngày cho giới hạn nửa số ngày.
	 */
	@Test
	void propose_motMonHaiBuaMotNgay_duoc() {
		UUID user = user();
		Food pho = food("Phở bò", "450");
		MealPlanRequest d = new MealPlanRequest(List.of(new MealPlanRequest.DayRequest(TODAY, List.of(
				new MealPlanRequest.MealRequest("LUNCH", List.of(new MealPlanRequest.ItemRequest(pho.getId(), null))),
				new MealPlanRequest.MealRequest("DINNER", List.of(new MealPlanRequest.ItemRequest(pho.getId(), null)))),
				List.of())));

		assertThat(plans.propose(user, d, TODAY).days()).hasSize(1);
	}

	/** Món trong bữa của thẻ một ngày. */
	private List<Food> inMeal(MealPlanResponse p, String meal) {
		return p.days().get(0).added().stream().filter(l -> l.meal().equals(meal))
				.map(l -> foods.findById(l.foodId()).orElseThrow()).toList();
	}

	/** Eval 12-30 M01: bữa tối chỉ có Nước cam ép, code tăng lên 3 ly. Giờ code ghép thêm cho đủ bữa. */
	@Test
	void propose_buaChiMonNhe_duocGhepThem() {
		UUID user = user();
		Food juice = food("Nước cam ép", "110", "DRINK");

		MealPlanResponse p = plans.propose(user, draft(TODAY, "LUNCH", List.of(juice.getId()), List.of()), TODAY);

		assertThat(inMeal(p, "LUNCH")).anyMatch(f -> "MAIN".equals(f.getKind()));
	}

	@Test
	void propose_nhieuLoi_baoMotLan() {
		UUID user = user();
		Food soda = food("Nước ngọt", "150", "SWEET");
		Food pho = food("Phở bò", "450");
		// Hai lỗi khác loại: đồ ngọt tự chọn (hai ngày đầu) và phở ở cả 3 ngày, quá 2.
		MealPlanRequest d = new MealPlanRequest(List.of(
				new MealPlanRequest.DayRequest(TODAY, List.of(meal("LUNCH", pho, soda)), List.of()),
				new MealPlanRequest.DayRequest(TODAY.plusDays(1), List.of(meal("LUNCH", pho, soda)), List.of()),
				new MealPlanRequest.DayRequest(TODAY.plusDays(2), List.of(meal("LUNCH", pho)), List.of())));

		assertThatThrownBy(() -> plans.propose(user, d, TODAY)).isInstanceOf(MealPlanInvalidException.class)
				.hasMessageContaining("đồ ngọt").hasMessageContaining(TODAY.toString())
				.hasMessageContaining("tối đa 2 ngày")
				// Trợ lý ghép phần gửi lại với lần trước nên dặn chỉ gửi bữa cần sửa (bớt chữ mô hình phải viết).
				.hasMessageContaining("Chỉ gửi lại các bữa cần sửa");
	}

	/** Bữa phụ một quả chuối là bình thường. */
	@Test
	void propose_buaPhuMotMonNhe_duoc() {
		UUID user = user();
		Food banana = food("Chuối", "90");

		assertThat(plans.propose(user, draft(TODAY, "SNACK", List.of(banana.getId()), List.of()), TODAY).days())
				.hasSize(1);
	}

	/** Món chính cộng món nhẹ thì đủ. */
	@Test
	void propose_buaCoMonChinh_duoc() {
		UUID user = user();
		Food juice = food("Nước cam ép", "110");
		Food rice = food("Cơm gà", "600");

		assertThat(plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId(), juice.getId()), List.of()), TODAY)
				.days()).hasSize(1);
	}

	/** "Thêm 2 quả trứng vào bữa sáng": món gọi tên thì bữa ít mấy cũng được. */
	@Test
	void propose_buaChiMonGoiTen_duoc() {
		UUID user = user();
		Food egg = food("Trứng gà luộc", "70");

		assertThat(plans.propose(user, new MealPlanRequest(List.of(lunch(TODAY, egg.getId(), new BigDecimal("2")))),
				TODAY).days()).hasSize(1);
	}

	/** Món người dùng gọi tên ("mỗi trưa 2 quả trứng") không tính vào giới hạn. */
	@Test
	void propose_monGoiTenLapMoiNgay_duoc() {
		UUID user = user();
		Food egg = food("Trứng gà luộc", "70");
		BigDecimal two = new BigDecimal("2");
		MealPlanRequest d = new MealPlanRequest(List.of(lunch(TODAY, egg.getId(), two),
				lunch(TODAY.plusDays(1), egg.getId(), two), lunch(TODAY.plusDays(2), egg.getId(), two)));

		assertThat(plans.propose(user, d, TODAY).days()).hasSize(3);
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
		assertThat(d.added()).extracting(MealPlanResponse.LineResponse::foodId).containsAll(add);
		assertThat(d.added()).allSatisfy(l -> assertThat(l.entryId()).isNull());
		// Cộng đủ phần lẻ rồi mới làm tròn, như NutrientSum: 1,5 × 165 = 247,5 không bị cắt còn 247 trước khi cộng.
		BigDecimal addedKcal = d.added().stream().map(l -> l.servings().multiply(l.kcal()))
				.reduce(new BigDecimal("100"), BigDecimal::add);
		assertThat(d.total().kcal()).isEqualTo(addedKcal.setScale(0, java.math.RoundingMode.HALF_UP).intValue());
		assertThat(d.target().kcal()).isEqualTo(2400);

		settings.patch(user, new NutritionPrefsRequest(null, null, List.of("Tôm")));
		assertThat(plans.propose(user, draft(TODAY, "DINNER", add, List.of()), TODAY).allergyNote()).isTrue();
	}

	/** Soát cuối: thẻ dựng lúc trước có tôm, sau đó người dùng ghi Dị ứng tôm ở Hồ sơ rồi mới bấm đồng ý. */
	@Test
	void apply_monVuaGhiDiUng_loi_khongGhi() {
		UUID user = user();
		Food shrimp = food("Tôm hấp", "300");
		MealPlanResponse plan = plans.propose(user, draft(TODAY, "LUNCH", List.of(shrimp.getId()), List.of()), TODAY);
		settings.patch(user, new NutritionPrefsRequest(null, null, List.of("Tôm")));

		assertThatThrownBy(() -> plans.apply(user, plan)).isInstanceOf(ResponseStatusException.class);
		assertThat(entries.findByUserIdAndEatDateOrderByCreatedAt(user, TODAY)).isEmpty();
	}

	@Test
	void apply_xoaVaThem() {
		UUID user = user();
		UUID drop = entry(user, TODAY, food("Trà sữa", "400"), false).id();
		Food rice = food("Cơm gà", "600");
		MealPlanResponse p = plans.propose(user, draft(TODAY, "DINNER", List.of(rice.getId()), List.of(drop)), TODAY);

		plans.apply(user, p);

		assertThat(entries.findById(drop)).isEmpty();
		assertThat(meals.day(user, TODAY).entries()).extracting(MealEntryResponse::foodId).contains(rice.getId());
		assertThat(meals.day(user, TODAY).entries()).allSatisfy(e -> {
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
		assertThat(meals.day(user, TODAY).entries()).hasSize(1 + p.days().get(0).added().size());
	}

	// ── Ghép bữa nhiều món (design-ghep-bua-v1): thẻ tuần 2.180–2.539 trên mức 3.010 vì mỗi bữa một món ──

	@Autowired
	private org.springframework.jdbc.core.JdbcTemplate jdbc;

	private void onlySeedFoods() {
		jdbc.update("UPDATE foods SET active = false WHERE source LIKE 'https://nguon.test%'");
	}

	/** Món seed thật (V26, V33): ghép trên số thật, không phải món thử. */
	private Food seed(String name) {
		return foods.findByActiveTrueOrderByNameVi().stream().filter(f -> f.getNameVi().equals(name)).findFirst()
				.orElseThrow();
	}

	private static MealPlanRequest.MealRequest meal(String meal, Food... picks) {
		return new MealPlanRequest.MealRequest(meal, java.util.Arrays.stream(picks)
				.map(f -> new MealPlanRequest.ItemRequest(f.getId(), null)).toList());
	}

	private static Set<LocalDate> dates(List<MealPlanRequest.DayRequest> days) {
		return days.stream().map(MealPlanRequest.DayRequest::date).collect(Collectors.toSet());
	}

	/** Người dùng xin cả ngày: mỗi bữa chính một món chính, bữa phụ để trống. */
	private MealPlanResponse week(UUID user, List<String> enabled) {
		List<String> dishes = List.of("Phở bò", "Cơm gà", "Phở gà", "Bún riêu", "Bún chả", "Bánh xèo", "Bún bò Huế");
		List<MealPlanRequest.DayRequest> list = new ArrayList<>();
		for (int i = 0; i < 7; i++) {
			List<MealPlanRequest.MealRequest> ms = new ArrayList<>();
			for (int m = 0; m < enabled.size(); m++) {
				ms.add("SNACK".equals(enabled.get(m)) ? meal("SNACK")
						: meal(enabled.get(m), seed(dishes.get((i * 3 + m) % dishes.size()))));
			}
			list.add(new MealPlanRequest.DayRequest(TODAY.plusDays(i), ms, List.of()));
		}
		return plans.propose(user, new MealPlanRequest(list), TODAY, new MealPlanService.Fill(dates(list), Map.of(), Set.of()));
	}

	@org.junit.jupiter.params.ParameterizedTest
	@org.junit.jupiter.params.provider.CsvSource({ "3010,135,84,4", "3010,135,84,3", "2200,110,61,4", "1700,130,47,3" })
	void ghep_caTuan_caloTrong10PhanTram(int kcal, int protein, int fat, int mealCount) {
		onlySeedFoods();
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(kcal, protein, fat));
		List<String> enabled = mealCount == 4 ? List.of("BREAKFAST", "LUNCH", "DINNER", "SNACK")
				: List.of("BREAKFAST", "LUNCH", "DINNER");
		settings.patch(user, new NutritionPrefsRequest(enabled, null, null));

		assertThat(week(user, enabled).days()).hasSize(7).allSatisfy(d -> {
			assertThat(d.total().kcal()).as("calo ngày " + d.date()).isBetween((int) (kcal * 0.9), (int) (kcal * 1.1));
			// Đạm không cam kết (spec), chỉ chặn lệch hẳn: 1.700 calo mà 130 g đạm thì khó đủ.
			assertThat(d.total().proteinG()).as("đạm ngày " + d.date()).isBetween((int) (protein * 0.7), (int) (protein * 1.6));
		});
	}

	@Test
	void ghep_buaTrua_coMonChinhRauTraiCay() {
		onlySeedFoods();
		Food rice = seed("Cơm gà");

		List<MealPlanResponse.LineResponse> lunch = plans
				.propose(user(), draft(TODAY, "LUNCH", List.of(rice.getId()), List.of()), TODAY).days().get(0).added();

		List<Food> in = lunch.stream().map(l -> foods.findById(l.foodId()).orElseThrow()).toList();
		assertThat(in).extracting(Food::getNameVi).contains("Cơm gà");
		assertThat(in).anyMatch(f -> "VEG".equals(f.getKind()) || MealPlanService.soup(f.getNameVi()));
		assertThat(in).anyMatch(f -> "FRUIT".equals(f.getKind()));
		assertThat(lunch).allMatch(l -> l.meal().equals("LUNCH"));
	}

	@Test
	void ghep_khongDinhKhongAn_khongDoNgot() {
		onlySeedFoods();
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(3010, 135, 84));
		settings.patch(user, new NutritionPrefsRequest(null, List.of("Thịt heo", "Gà"), List.of("Sữa")));
		List<MealPlanRequest.DayRequest> list = java.util.stream.IntStream.range(0, 7)
				.mapToObj(i -> new MealPlanRequest.DayRequest(TODAY.plusDays(i),
						List.of(meal("BREAKFAST"), meal("LUNCH"), meal("DINNER"), meal("SNACK")), List.of()))
				.toList();

		MealPlanResponse p = plans.propose(user, new MealPlanRequest(list), TODAY,
				new MealPlanService.Fill(dates(list), Map.of(), Set.of()));

		assertThat(p.days()).flatExtracting(MealPlanResponse.DayResponse::added).isNotEmpty().allSatisfy(o -> {
			MealPlanResponse.LineResponse l = (MealPlanResponse.LineResponse) o;
			Food f = foods.findById(l.foodId()).orElseThrow();
			assertThat(FoodTerms.blocksAny(List.of("Thịt heo", "Gà", "Sữa"), f)).as(f.getNameVi()).isFalse();
			assertThat(f.getKind()).as(f.getNameVi()).isNotEqualTo("SWEET");
		});
	}

	@Test
	void ghep_monChinhCodeChon_khongQuaNuaSoNgay() {
		onlySeedFoods();
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(2400, 150, 67));
		List<MealPlanRequest.DayRequest> list = java.util.stream.IntStream.range(0, 7).mapToObj(
				i -> new MealPlanRequest.DayRequest(TODAY.plusDays(i), List.of(meal("LUNCH")), List.of())).toList();

		MealPlanResponse p = plans.propose(user, new MealPlanRequest(list), TODAY,
				new MealPlanService.Fill(dates(list), Map.of(), Set.of()));

		Map<UUID, Long> days = p.days().stream()
				.flatMap(d -> d.added().stream().map(MealPlanResponse.LineResponse::foodId).distinct())
				.filter(id -> {
					Food f = foods.findById(id).orElseThrow();
					return "MAIN".equals(f.getKind()) && !MealPlanService.staple(f);
				}).collect(Collectors.groupingBy(id -> id, Collectors.counting()));
		assertThat(days).isNotEmpty();
		assertThat(days.values()).allSatisfy(n -> assertThat(n).isLessThanOrEqualTo(4L));
	}

	@Test
	void ghep_motBua_khongDungBuaKhac() {
		onlySeedFoods();
		MealPlanResponse p = plans.propose(user(),
				draft(TODAY, "BREAKFAST", List.of(seed("Phở bò").getId()), List.of()), TODAY);

		assertThat(p.days().get(0).added()).hasSizeGreaterThan(1).allMatch(l -> l.meal().equals("BREAKFAST"));
	}

	@Test
	void ghep_buaChiMonGoiTen_khongThem() {
		MealPlanResponse p = plans.propose(user(), new MealPlanRequest(
				List.of(lunch(TODAY, seed("Trứng gà luộc").getId(), new BigDecimal("2")))), TODAY);

		assertThat(p.days().get(0).added()).singleElement()
				.satisfies(l -> assertThat(l.servings()).isEqualByComparingTo("2"));
	}

	@Test
	void ghep_chiBoDong_khongThem() {
		UUID user = user();
		UUID line = entry(user, TODAY, seed("Phở bò"), false).id();

		MealPlanResponse p = plans.propose(user,
				new MealPlanRequest(List.of(new MealPlanRequest.DayRequest(TODAY, List.of(), List.of(line)))), TODAY);

		assertThat(p.days().get(0).added()).isEmpty();
	}

	@Test
	void ghep_monDaBo_khongThemLai() {
		onlySeedFoods();
		UUID user = user();
		UUID rice = seed("Cơm gà").getId();
		MealPlanRequest d = draft(TODAY, "LUNCH", List.of(rice), List.of());
		Set<UUID> first = plans.propose(user, d, TODAY).days().get(0).added().stream()
				.map(MealPlanResponse.LineResponse::foodId).filter(id -> !id.equals(rice)).collect(Collectors.toSet());

		MealPlanResponse p = plans.propose(user, d, TODAY,
				new MealPlanService.Fill(Set.of(), Map.of(TODAY + " LUNCH", first), Set.of()));

		assertThat(first).isNotEmpty();
		assertThat(p.days().get(0).added()).extracting(MealPlanResponse.LineResponse::foodId)
				.doesNotContainAnyElementsOf(first);
	}

	private static final List<String> FOUR = List.of("BREAKFAST", "LUNCH", "DINNER", "SNACK");

	/** Soát code 01-01: món bù lấy mọi món nền nên bữa phụ có miến, bữa trưa bún bò kèm bún gạo. Thiết kế: cơm hay khoai. */
	@Test
	void ghep_monBu_chiComHayKhoai_buaPhuChiKhoai() {
		onlySeedFoods();
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(3400, 150, 95));
		settings.patch(user, new NutritionPrefsRequest(FOUR, null, null));

		assertThat(week(user, FOUR).days()).allSatisfy(d -> d.added().forEach(l -> {
			Food f = foods.findById(l.foodId()).orElseThrow();
			if (MealPlanService.staple(f)) {
				assertThat(f.getNameVi()).as(l.meal()).matches("SNACK".equals(l.meal()) ? "Khoai .*" : "(Khoai|Cơm) .*");
			}
		}));
	}

	/** Lời dặn cho để trống bữa phụ: xin riêng bữa phụ thì mô hình gửi danh sách rỗng, thẻ không được rỗng. */
	@Test
	void ghep_buaGuiRong_vanGhep() {
		onlySeedFoods();

		MealPlanResponse p = plans.propose(user(), draft(TODAY, "SNACK", List.of(), List.of()), TODAY);

		assertThat(p.days().get(0).added()).isNotEmpty().allMatch(l -> l.meal().equals("SNACK"));
	}

	/** Thử trên app 01-01: bữa phụ ra nửa bánh mì thịt với nửa chả giò, không sữa không trái cây. */
	@Test
	void ghep_buaPhu_boMonChinhTroLyTuChon_giuMonGoiTen() {
		onlySeedFoods();
		UUID rice = seed("Cơm gà").getId();

		assertThat(inMeal(plans.propose(user(), draft(TODAY, "SNACK", List.of(rice), List.of()), TODAY), "SNACK"))
				.isNotEmpty().extracting(Food::getId).doesNotContain(rice);
		var named = new MealPlanRequest(List.of(new MealPlanRequest.DayRequest(TODAY, List.of(new MealPlanRequest.MealRequest(
				"SNACK", List.of(new MealPlanRequest.ItemRequest(rice, java.math.BigDecimal.ONE)))), List.of())));
		assertThat(inMeal(plans.propose(user(), named, TODAY), "SNACK")).extracting(Food::getId).contains(rice);
	}

	/** Thử mô hình thật 01-01: đổi bữa trưa sang phở gà thì bữa còn mỗi phở, ngày tụt 500 calo. */
	@Test
	void ghep_doiBuaTrenThe_sangMonGoiTen_vanGhep() {
		onlySeedFoods();
		UUID rice = seed("Cơm gà").getId();
		var named = new MealPlanRequest(List.of(new MealPlanRequest.DayRequest(TODAY, List.of(new MealPlanRequest.MealRequest(
				"LUNCH", List.of(new MealPlanRequest.ItemRequest(rice, java.math.BigDecimal.ONE)))), List.of())));

		MealPlanResponse p = plans.propose(user(), named, TODAY,
				new MealPlanService.Fill(Set.of(), Map.of(TODAY + " LUNCH", Set.of(UUID.randomUUID())), Set.of()));

		assertThat(inMeal(p, "LUNCH")).hasSizeGreaterThan(1);
		assertThat(inMeal(plans.propose(user(), named, TODAY), "LUNCH")).hasSize(1);
	}

	/** Eval 01-01: "Cơm chiên gà" còn được kèm "Cơm trắng". Món chính đã là cơm thì bù bằng khoai. */
	@Test
	void ghep_monChinhLaCom_khongThemComTrang() {
		onlySeedFoods();
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(3400, 150, 95));
		UUID rice = seed("Cơm gà").getId();

		MealPlanResponse p = plans.propose(user, draft(TODAY, "LUNCH", List.of(rice), List.of()), TODAY);

		assertThat(inMeal(p, "LUNCH")).extracting(Food::getNameVi).doesNotContain("Cơm trắng", "Cơm gạo lứt");
	}

	/** Soát vòng 2: lời dặn bảo để trống bữa phụ, code ghép thêm vào bữa phụ đã ăn. */
	@Test
	void ghep_caNgay_buaDaAnGuiRong_khongBu() {
		onlySeedFoods();
		UUID user = user();
		settings.setTarget(user, new NutritionTargetRequest(3400, 150, 95));
		entry(user, TODAY, seed("Chuối"), true);
		jdbc.update("UPDATE meal_entries SET meal = 'SNACK' WHERE user_id = ?", user);

		MealPlanResponse p = plans.propose(user, draft(TODAY, "SNACK", List.of(), List.of()), TODAY,
				new MealPlanService.Fill(Set.of(TODAY), Map.of(), Set.of()));

		assertThat(inMeal(p, "SNACK")).isEmpty();
	}

	/** Soát vòng 2: món chính ở bữa phụ đã bỏ qua vẫn bị đếm vào luật "một món tối đa nửa số ngày". */
	@Test
	void ghep_monChinhBuaPhu_khongTinhLapMon() {
		onlySeedFoods();
		Food rice = seed("Cơm gà");
		Food pho = seed("Phở bò");
		var list = List.of(
				new MealPlanRequest.DayRequest(TODAY, List.of(meal("LUNCH", rice)), List.of()),
				new MealPlanRequest.DayRequest(TODAY.plusDays(1), List.of(meal("LUNCH", pho), meal("SNACK", rice)),
						List.of()));

		assertThat(plans.propose(user(), new MealPlanRequest(list), TODAY).days()).hasSize(2);
	}

	@Test
	void ghep_boDongKemBuaRong_khongThem() {
		UUID user = user();
		UUID line = entry(user, TODAY, seed("Phở bò"), false).id();

		MealPlanResponse p = plans.propose(user, draft(TODAY, "SNACK", List.of(), List.of(line)), TODAY);

		assertThat(p.days().get(0).added()).isEmpty();
	}

	/** Soát code 01-01: ăn chay chỉ còn món nền, đậu hũ dưới 6 g đạm nên không được ghép và bữa bị trả lại. */
	@Test
	void ghep_anChay_khongTraLoi() {
		onlySeedFoods();
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(2200, 110, 61));
		settings.patch(user, new NutritionPrefsRequest(null,
				List.of("Thịt heo", "Thịt bò", "Gà", "Tôm", "Cua", "Cá", "Trứng"), null));
		List<MealPlanRequest.DayRequest> list = java.util.stream.IntStream.range(0, 7)
				.mapToObj(i -> new MealPlanRequest.DayRequest(TODAY.plusDays(i),
						List.of(meal("BREAKFAST"), meal("LUNCH"), meal("DINNER")), List.of()))
				.toList();

		assertThat(plans.propose(user, new MealPlanRequest(list), TODAY,
				new MealPlanService.Fill(dates(list), Map.of(), Set.of())).days()).hasSize(7)
				.allSatisfy(d -> assertThat(d.added()).isNotEmpty());
	}

	/** Xin cả ngày thắng "giữ nguyên": bữa trưa một món trên thẻ vẫn được bù khi người dùng mở ra cả ngày. */
	@Test
	void ghep_caNgay_buaGiuNguyenVanDuocBu() {
		onlySeedFoods();
		UUID rice = seed("Cơm gà").getId();

		MealPlanResponse p = plans.propose(user(), draft(TODAY, "LUNCH", List.of(rice), List.of()), TODAY,
				new MealPlanService.Fill(Set.of(TODAY), Map.of(), Set.of(TODAY + " LUNCH")));

		assertThat(inMeal(p, "LUNCH")).hasSizeGreaterThan(1);
	}

	/** Thiết kế: món đang có giữ nguyên, code bù phần thiếu. Bữa đã ăn thì thôi. */
	@Test
	void ghep_caNgay_buBuaDaCoMonChuaAn() {
		onlySeedFoods();
		UUID user = user();
		entry(user, TODAY, seed("Phở bò"), false);
		entry(user, TODAY, seed("Bánh cuốn"), true);
		jdbc.update("UPDATE meal_entries SET meal = 'DINNER' WHERE user_id = ? AND eaten", user);
		MealPlanRequest d = new MealPlanRequest(
				List.of(new MealPlanRequest.DayRequest(TODAY, List.of(), List.of())));

		MealPlanResponse p = plans.propose(user, d, TODAY, new MealPlanService.Fill(Set.of(TODAY), Map.of(), Set.of()));

		assertThat(inMeal(p, "LUNCH")).isNotEmpty();
		assertThat(inMeal(p, "DINNER")).isEmpty();
	}

	/** Bữa giữ nguyên như thẻ đang chờ thì không ghép thêm: lên lại thẻ không tự đổi ngày người dùng đã xem. */
	@Test
	void ghep_buaGiuNguyen_khongThem() {
		UUID rice = seed("Cơm gà").getId();
		MealPlanRequest d = draft(TODAY, "LUNCH", List.of(rice), List.of());

		MealPlanResponse p = plans.propose(user(), d, TODAY,
				new MealPlanService.Fill(Set.of(), Map.of(), Set.of(TODAY + " LUNCH")));

		assertThat(p.days().get(0).added()).extracting(MealPlanResponse.LineResponse::foodId).containsExactly(rice);
	}

	/** Lên lại thẻ: cơm trắng code ghép mỗi ngày được gửi lại như món mô hình chọn, không được vấp luật đa dạng. */
	@Test
	void ghep_comTrangHangNgay_khongVapDaDang() {
		Food rice = seed("Cơm trắng");
		Food chicken = seed("Ức gà hầm bỏ da");
		List<MealPlanRequest.DayRequest> list = java.util.stream.IntStream.range(0, 7).mapToObj(
				i -> new MealPlanRequest.DayRequest(TODAY.plusDays(i), List.of(meal("LUNCH", rice, chicken)), List.of()))
				.toList();

		assertThat(plans.propose(user(), new MealPlanRequest(list), TODAY).days()).hasSize(7);
	}

	// ── Loại món (12-31): thẻ tuần có bữa tối 3 lon Pepsi, bữa trưa 3 ly trà sữa, bữa sáng chỉ chuối với dưa hấu ──

	/** Soát 12-31: món sát ngưỡng món nền xét bằng số đã làm tròn thì bối cảnh ghi MAIN mà code kiểm là món nền. */
	@Test
	void context_monNenSatNguong_xetBangSoThat() {
		UUID user = user();
		Food rice = food("Cơm sát ngưỡng", "226", "5.6", "MAIN", null);

		assertThat(plans.context(user, TODAY, TODAY, TODAY).foods()).filteredOn(l -> l.id().equals(rice.getId()))
				.singleElement().satisfies(l -> assertThat(l.kind()).isEqualTo("BASE"));
	}

	@Test
	void context_coLoaiMon() {
		UUID user = user();
		Food soda = food("Nước ngọt", "150", "SWEET");

		assertThat(plans.context(user, TODAY, TODAY, TODAY).foods()).filteredOn(l -> l.id().equals(soda.getId()))
				.singleElement().satisfies(l -> assertThat(l.kind()).isEqualTo("SWEET"));
	}

	@Test
	void propose_doNgotTuChon_loi() {
		UUID user = user();
		Food rice = food("Cơm gà", "600", "MAIN");
		Food soda = food("Nước ngọt", "150", "SWEET");

		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId(), soda.getId()), List.of()),
				TODAY)).isInstanceOf(MealPlanInvalidException.class).hasMessageContaining("đồ ngọt");
	}

	@Test
	void propose_doNgotGoiTen_duoc() {
		UUID user = user();
		Food rice = food("Cơm gà", "600", "MAIN");
		Food tea = food("Trà sữa", "300", "SWEET");
		MealPlanRequest d = new MealPlanRequest(List.of(new MealPlanRequest.DayRequest(TODAY, List.of(
				new MealPlanRequest.MealRequest("LUNCH", List.of(new MealPlanRequest.ItemRequest(rice.getId(), null),
						new MealPlanRequest.ItemRequest(tea.getId(), BigDecimal.ONE)))), List.of())));

		assertThat(plans.propose(user, d, TODAY).days().get(0).added()).extracting(MealPlanResponse.LineResponse::foodId)
				.contains(rice.getId(), tea.getId());
	}

	@Test
	void propose_buaChinhKhongCoMonChinh_duocGhepMonChinh() {
		UUID user = user();
		Food chicken = food("Ức gà", "165", "SIDE");
		Food egg = food("Trứng", "70", "SIDE");

		MealPlanResponse p = plans.propose(user,
				draft(TODAY, "BREAKFAST", List.of(chicken.getId(), egg.getId()), List.of()), TODAY);

		assertThat(inMeal(p, "BREAKFAST")).anyMatch(f -> "MAIN".equals(f.getKind()))
				.allMatch(f -> !FoodTerms.blocks("Thịt heo", f));
	}

	/** Bữa đã có cơm trắng thì thêm ức gà là đủ bữa: món chính tính cả món đang có. */
	@Test
	void propose_monChinhDangCoTrongBua_themMonKem_duoc() {
		UUID user = user();
		entry(user, TODAY, food("Cơm trắng", "200", "MAIN"), false);
		Food chicken = food("Ức gà", "165", "SIDE");

		assertThat(plans.propose(user, draft(TODAY, "LUNCH", List.of(chicken.getId()), List.of()), TODAY).days())
				.hasSize(1);
	}

	@Test
	void propose_buaPhuChiMonKem_duoc() {
		UUID user = user();
		Food yogurt = food("Sữa chua", "100", "SIDE");

		assertThat(plans.propose(user, draft(TODAY, "SNACK", List.of(yogurt.getId()), List.of()), TODAY).days())
				.hasSize(1);
	}

	@Test
	void propose_doUongTuChon_1Ly() {
		UUID user = user();
		Food rice = food("Cơm gà", "600", "MAIN");
		Food milk = food("Sữa đậu nành", "100", "DRINK");

		assertThat(plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId(), milk.getId()), List.of()), TODAY)
				.days().get(0).added()).filteredOn(l -> l.foodId().equals(milk.getId())).singleElement()
				.satisfies(l -> assertThat(l.servings()).isEqualByComparingTo("1"));
	}

	@Test
	void propose_traiCayTuChon_toiDa2Phan() {
		UUID user = user();
		Food banana = food("Chuối", "90", "FRUIT");

		assertThat(plans.propose(user, draft(TODAY, "SNACK", List.of(banana.getId()), List.of()), TODAY).days().get(0)
				.added()).filteredOn(l -> l.foodId().equals(banana.getId())).singleElement()
				.satisfies(l -> assertThat(l.servings()).isLessThanOrEqualTo(new BigDecimal("2")));
	}

	// ── Kiểm lại 12-31: món có thịt heo mà tên không ghi, mì gói 3 gói, cơm trắng ăn một mình, canh làm bữa phụ ──

	private Food food(String name, String kcal, String proteinG, String kind, String ingredients) {
		Food f = new Food(name + " " + UUID.randomUUID().toString().substring(0, 8), "1 phần", new BigDecimal(kcal),
				new BigDecimal(proteinG), new BigDecimal("40"), new BigDecimal("8"), "https://nguon.test", kind);
		f.setIngredients(ingredients);
		return foods.save(f);
	}

	/** Id các món gợi ý trong câu lỗi ("ví dụ <id> <tên>, <id> <tên>", "đổi sang <id> <tên>", "thêm <id> <tên>"); tên món thử của bài khác có thể chứa UUID. */
	private static List<UUID> idsIn(String text) {
		return java.util.regex.Pattern.compile("(?:ví dụ |, |: |đổi sang |nền |thêm |bằng )([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})")
				.matcher(text).results().map(r -> UUID.fromString(r.group(1))).toList();
	}

	private String errorOf(UUID user, MealPlanRequest d) {
		return org.assertj.core.api.Assertions.catchThrowableOfType(MealPlanInvalidException.class,
				() -> plans.propose(user, d, TODAY)).getMessage();
	}

	@Test
	void context_monCoNguyenLieuDinhKhongAn_bo() {
		UUID user = user();
		Food banhMi = food("Bánh mì", "380", "18", "MAIN", "bột mì, thịt heo");

		assertThat(plans.context(user, TODAY, TODAY, TODAY).foods())
				.extracting(MealPlanContextResponse.FoodLineResponse::id).doesNotContain(banhMi.getId());
	}

	@Test
	void propose_monCoNguyenLieuDinhKhongAn_loi() {
		UUID user = user();
		Food banhMi = food("Bánh mì", "380", "18", "MAIN", "bột mì, thịt heo");

		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(banhMi.getId()), List.of()), TODAY))
				.isInstanceOf(MealPlanInvalidException.class).hasMessageContaining("Thịt heo");
	}

	/**
	 * Eval 12-31 vòng 9: lỗi "dính mục, chọn món khác" thì mô hình gửi lại y nguyên 4 lần. Lỗi gom với lỗi khác, cho
	 * gửi phần sửa, nêu sẵn món cùng loại không dính.
	 */
	@Test
	void propose_monDinhKhongAn_gomLoi_goiYMonCungLoai() {
		UUID user = user();
		Food banhMi = food("Bánh mì", "380", "18", "MAIN", "bột mì, thịt heo");
		food("Phở bò", "450");

		MealPlanInvalidException e = org.assertj.core.api.Assertions.catchThrowableOfType(MealPlanInvalidException.class,
				() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(banhMi.getId()), List.of()), TODAY));

		assertThat(e.partial()).isTrue();
		assertThat(e.getMessage()).contains("Thịt heo")
				// Eval 12-31 vòng 33: câu lỗi chỉ ghi tên món thì mô hình thay nhầm bữa phụ, bữa sáng giữ Bánh cuốn tới hết
				// lượt. Ghi id (thành mã M…) để mô hình biết thay đúng mã nào.
				// Soát 12-31: chữ "bỏ M5" dễ làm mô hình đưa mã món vào drop (chỗ bỏ dòng), nên ghi "thay ... bằng".
				.contains("Bữa LUNCH ngày " + TODAY + " thay " + banhMi.getId() + " " + banhMi.getNameVi());
		assertThat(idsIn(e.getMessage())).isNotEmpty().doesNotContain(banhMi.getId()).allSatisfy(id -> {
			Food f = foods.findById(id).orElseThrow();
			assertThat(f.getKind()).isEqualTo("MAIN");
			assertThat(FoodTerms.blocks("Thịt heo", f)).as(f.getNameVi()).isFalse();
		});
	}

	/** Món người dùng tự ghi dính Không ăn: code đánh dấu để trợ lý biết bỏ, không để mô hình đoán theo tên. */
	@Test
	void context_dongDangCoDinhKhongAn_danhDau() {
		UUID user = user();
		Food banhMi = food("Bánh mì", "380", "18", "MAIN", "bột mì, thịt heo");
		Food pho = food("Phở bò", "450");
		entry(user, TODAY, banhMi, false);
		entry(user, TODAY, pho, false);

		assertThat(plans.context(user, TODAY, TODAY, TODAY).days().get(0).entries())
				.extracting(MealPlanContextResponse.EntryLineResponse::nameVi, MealPlanContextResponse.EntryLineResponse::blocked)
				.containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(banhMi.getNameVi(), true),
						org.assertj.core.groups.Tuple.tuple(pho.getNameVi(), false));
	}

	@Test
	void apply_monCoNguyenLieuVuaGhiKhongAn_loi_khongGhi() {
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(2400, 150, 67));
		Food banhMi = food("Bánh mì", "380", "18", "MAIN", "bột mì, thịt heo");
		MealPlanResponse plan = plans.propose(user, draft(TODAY, "LUNCH", List.of(banhMi.getId()), List.of()), TODAY);
		settings.patch(user, new NutritionPrefsRequest(null, List.of("Thịt heo"), null));

		assertThatThrownBy(() -> plans.apply(user, plan)).isInstanceOf(ResponseStatusException.class);
		assertThat(entries.findByUserIdAndEatDateOrderByCreatedAt(user, TODAY)).isEmpty();
	}

	@Test
	void blockedNames_xetCaNguyenLieu() {
		UUID user = newAuthedUser(Role.USER).userId();
		settings.setTarget(user, new NutritionTargetRequest(2400, 150, 67));
		Food banhMi = food("Bánh mì", "380", "18", "MAIN", "bột mì, thịt heo");
		Food egg = food("Trứng", "77", "6", "SIDE", "trứng");
		MealPlanResponse plan = plans.propose(user, draft(TODAY, "LUNCH", List.of(banhMi.getId(), egg.getId()), List.of()),
				TODAY);

		assertThat(plans.blockedNames(plan, List.of("Thịt heo"))).contains(banhMi.getNameVi())
				.doesNotContain(egg.getNameVi());
		assertThat(plans.blockedNames(plan, List.of("Tôm"))).isEmpty();
	}

	/** Kiểm 12-31: Mì phở ăn liền × 2,5–3 gói gần như mọi thẻ tuần. Món chính tự chọn tối đa 2 phần. */
	@Test
	void propose_monChinhTuChon_toiDa2Phan() {
		UUID user = user();
		Food rice = food("Cơm gà", "200", "MAIN");

		assertThat(plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId()), List.of()), TODAY).days().get(0)
				.added()).filteredOn(l -> l.foodId().equals(rice.getId())).singleElement()
				.satisfies(l -> assertThat(l.servings()).isLessThanOrEqualTo(new BigDecimal("2")));
	}

	/** Kiểm 12-31: Cơm trắng, Miến, Bún gạo × 3 ăn một mình. Bữa chỉ có món nền thì code ghép thêm món đạm. */
	@Test
	void propose_buaChiMonNenItDam_duocGhepMonDam() {
		UUID user = user();
		Food rice = food("Cơm trắng", "204", "4.2", "MAIN", "gạo");

		MealPlanResponse p = plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId()), List.of()), TODAY);

		assertThat(inMeal(p, "LUNCH")).anyMatch(f -> "SIDE".equals(f.getKind()) && f.getProteinG().doubleValue() >= 6);
	}

	@Test
	void propose_monNenKemMonKem_duoc() {
		UUID user = user();
		Food rice = food("Cơm trắng", "204", "4.2", "MAIN", "gạo");
		Food chicken = food("Ức gà", "150", "28", "SIDE", "thịt gà");

		assertThat(plans.propose(user, draft(TODAY, "LUNCH", List.of(rice.getId(), chicken.getId()), List.of()), TODAY)
				.days()).hasSize(1);
	}

	/** Bữa phụ một củ khoai lang là bình thường. */
	@Test
	void propose_buaPhuMonNen_duoc() {
		UUID user = user();
		Food potato = food("Khoai lang luộc", "94", "1.3", "MAIN", "");

		assertThat(plans.propose(user, draft(TODAY, "SNACK", List.of(potato.getId()), List.of()), TODAY).days())
				.hasSize(1);
	}

	/** Kiểm 12-31: Canh rau xanh nấu thịt làm bữa phụ. Canh ăn với cơm ở bữa chính. */
	@Test
	void propose_canhBuaPhu_loi() {
		UUID user = user();
		Food soup = food("Canh rau", "52", "7", "SIDE", "rau");

		assertThat(errorOf(user, draft(TODAY, "SNACK", List.of(soup.getId()), List.of())))
				.contains("Bữa SNACK ngày " + TODAY + " thay " + soup.getId() + " " + soup.getNameVi());
	}



	/**
	 * Eval 12-31 vòng 14: kiêng thịt heo chỉ còn 5 món chính có đạm, đủ số ngày hết thì câu lỗi không còn món gợi ý,
	 * mô hình gửi mãi. Gợi ý món nền kèm món kèm có đạm.
	 */
	@Test
	void pool_hetMonChinhCoDam_goiYMonNenKemMonKem() {
		Food dish = unsaved("Phở thử", "450", "28", "MAIN");
		Food rice = unsaved("Cơm trắng thử", "204", "4", "MAIN");
		Food chicken = unsaved("Ức gà thử", "150", "28", "SIDE");
		// Món nền cũng là món chính, cũng tính số ngày: đã đủ thì gợi ý xong lại vấp lỗi lặp món.
		Food noodles = unsaved("Miến thử", "330", "1", "MAIN");
		Map<UUID, Set<LocalDate>> kept = new java.util.HashMap<>(Map.of(dish.getId(), new java.util.HashSet<>(Set.of(
				TODAY.plusDays(1))), noodles.getId(), new java.util.HashSet<>(Set.of(TODAY.plusDays(1)))));
		MealPlanService.Pool pool = new MealPlanService.Pool(List.of(), Map.of(), List.of(dish, rice, chicken, noodles),
				Map.of(dish.getId(), 1L, noodles.getId(), 1L), 1, kept);

		String hint = MealPlanService.missingMain("BREAKFAST", TODAY, pool);

		assertThat(hint).contains("đủ số ngày");
		assertThat(idsIn(hint)).containsExactly(rice.getId(), chicken.getId());
	}

	/**
	 * Eval 12-31 vòng 25: kiêng thịt heo còn ít món chính, ba món cùng dư ngày thì câu lỗi gợi ý cùng một món cho cả ba,
	 * đổi xong món đó lại dư, mô hình đổi qua đổi lại tới lúc hết giờ. Áp mọi gợi ý thì không món nào dư.
	 */
	@Test
	void variety_haiMonCungDu_goiYKhongLamDuMonKhac() {
		Food a = unsaved("Phở thử", "450", "28", "MAIN");
		Food b = unsaved("Cơm gà thử", "500", "30", "MAIN");
		Food c = unsaved("Bún bò thử", "480", "26", "MAIN");
		Food d = unsaved("Phở gà thử", "420", "25", "MAIN");
		// Thẻ 5 ngày, tối đa 3: A trưa ngày 1-4, B tối ngày 2-5, C sáng ngày 1-2, D sáng ngày 3. Gợi ý riêng từng món đều
		// được chọn C (2 + 1 = 3), đổi cả hai sang C thì C có ở 4 ngày.
		Map<LocalDate, Map<String, UUID>> plan = new java.util.TreeMap<>();
		for (int i = 0; i < 5; i++) {
			plan.put(TODAY.plusDays(i), new LinkedHashMap<>());
		}
		for (int i = 0; i < 4; i++) {
			plan.get(TODAY.plusDays(i)).put("LUNCH", a.getId());
			plan.get(TODAY.plusDays(i + 1)).put("DINNER", b.getId());
		}
		plan.get(TODAY).put("BREAKFAST", c.getId());
		plan.get(TODAY.plusDays(1)).put("BREAKFAST", c.getId());
		plan.get(TODAY.plusDays(2)).put("BREAKFAST", d.getId());
		List<MealPlanRequest.DayRequest> sorted = plan.entrySet().stream().map(e -> new MealPlanRequest.DayRequest(e.getKey(),
				e.getValue().entrySet().stream().map(m -> new MealPlanRequest.MealRequest(m.getKey(),
						List.of(new MealPlanRequest.ItemRequest(m.getValue(), null)))).toList(), List.of())).toList();
		Map<UUID, Food> active = Map.of(a.getId(), a, b.getId(), b, c.getId(), c, d.getId(), d);
		MealPlanService.Pool pool = new MealPlanService.Pool(List.of(), active, List.of(a, b, c, d), Map.of(), 3,
				MealPlanService.mainDays(sorted, active, 3));
		List<String> problems = new ArrayList<>();

		MealPlanService.checkVariety(sorted, Set.of(a.getId(), b.getId(), c.getId(), d.getId()), pool, problems);

		java.util.regex.Pattern.compile("bữa (\\w+) ngày (\\S+) bỏ .+? đổi sang ([0-9a-f-]{36})").matcher(String.join("; ", problems))
				.results().forEach(r -> plan.get(LocalDate.parse(r.group(2))).put(r.group(1), UUID.fromString(r.group(3))));
		Map<UUID, Long> days = plan.values().stream().flatMap(m -> m.values().stream().distinct())
				.collect(Collectors.groupingBy(id -> id, Collectors.counting()));
		assertThat(problems).isNotEmpty();
		assertThat(days.values()).allSatisfy(n -> assertThat(n).isLessThanOrEqualTo(3L));
	}

	/**
	 * Soát 12-31: gợi ý "thêm món chính" cho bữa trống và gợi ý đổi món dư ngày cùng một câu lỗi phải chung số ngày,
	 * không thì cả hai cùng gợi ý một món, áp hết thì món đó dư.
	 */
	@Test
	void variety_thieuMonChinhVaMonDu_chungSoNgay() {
		Food a = unsaved("Phở thử", "450", "28", "MAIN");
		Food c = unsaved("Bún bò thử", "480", "26", "MAIN");
		// Thẻ 5 ngày, tối đa 3: A trưa ngày 1-4 (dư ngày 4), C sáng ngày 1-2, bữa tối ngày 5 chưa có món chính. C chỉ còn
		// chỗ cho một ngày.
		Map<LocalDate, Map<String, UUID>> plan = new java.util.TreeMap<>();
		for (int i = 0; i < 5; i++) {
			plan.put(TODAY.plusDays(i), new LinkedHashMap<>());
		}
		for (int i = 0; i < 4; i++) {
			plan.get(TODAY.plusDays(i)).put("LUNCH", a.getId());
		}
		plan.get(TODAY).put("BREAKFAST", c.getId());
		plan.get(TODAY.plusDays(1)).put("BREAKFAST", c.getId());
		List<MealPlanRequest.DayRequest> sorted = plan.entrySet().stream().map(e -> new MealPlanRequest.DayRequest(e.getKey(),
				e.getValue().entrySet().stream().map(m -> new MealPlanRequest.MealRequest(m.getKey(),
						List.of(new MealPlanRequest.ItemRequest(m.getValue(), null)))).toList(), List.of())).toList();
		Map<UUID, Food> active = Map.of(a.getId(), a, c.getId(), c);
		MealPlanService.Pool pool = new MealPlanService.Pool(List.of(), active, List.of(a, c), Map.of(), 3,
				MealPlanService.mainDays(sorted, active, 3));
		List<String> problems = new ArrayList<>();

		problems.add(MealPlanService.missingMain("DINNER", TODAY.plusDays(4), pool));
		MealPlanService.checkVariety(sorted, Set.of(a.getId(), c.getId()), pool, problems);

		String all = String.join("; ", problems);
		java.util.regex.Pattern.compile("Bữa (\\w+) ngày (\\S+) chưa có món chính \\(MAIN\\): thêm ([0-9a-f-]{36})")
				.matcher(all).results()
				.forEach(r -> plan.get(LocalDate.parse(r.group(2))).put(r.group(1), UUID.fromString(r.group(3))));
		java.util.regex.Pattern.compile("bữa (\\w+) ngày (\\S+) bỏ .+? đổi sang ([0-9a-f-]{36})").matcher(all).results()
				.forEach(r -> plan.get(LocalDate.parse(r.group(2))).put(r.group(1), UUID.fromString(r.group(3))));
		// Hết món chính còn chỗ thì bữa đó đổi sang món nền kèm món kèm, không còn món chính đang đếm.
		java.util.regex.Pattern.compile("bữa (\\w+) ngày (\\S+) bỏ .+? đổi sang một món nền").matcher(all).results()
				.forEach(r -> plan.get(LocalDate.parse(r.group(2))).remove(r.group(1)));
		Map<UUID, Long> days = plan.values().stream().flatMap(m -> m.values().stream().distinct())
				.collect(Collectors.groupingBy(id -> id, Collectors.counting()));
		assertThat(plan.get(TODAY.plusDays(4))).containsKey("DINNER");
		assertThat(days.values()).allSatisfy(n -> assertThat(n).isLessThanOrEqualTo(3L));
	}

	/** Soát 12-31: món chính ở bữa phụ (khoai lang) dư ngày thì không gợi ý đổi bữa phụ sang một tô phở. */
	@Test
	void variety_buaPhuDu_khongGoiYMonChinh() {
		Food khoai = unsaved("Khoai lang thử", "130", "2", "MAIN");
		Food pho = unsaved("Phở thử", "450", "28", "MAIN");
		List<MealPlanRequest.DayRequest> sorted = java.util.stream.IntStream.range(0, 3)
				.mapToObj(i -> new MealPlanRequest.DayRequest(TODAY.plusDays(i), List.of(new MealPlanRequest.MealRequest(
						"SNACK", List.of(new MealPlanRequest.ItemRequest(khoai.getId(), null)))), List.of())).toList();
		Map<UUID, Food> active = Map.of(khoai.getId(), khoai, pho.getId(), pho);
		MealPlanService.Pool pool = new MealPlanService.Pool(List.of(), active, List.of(khoai, pho), Map.of(), 2,
				MealPlanService.mainDays(sorted, active, 2));
		List<String> problems = new ArrayList<>();

		MealPlanService.checkVariety(sorted, Set.of(khoai.getId()), pool, problems);

		assertThat(problems).singleElement().asString().contains("bữa SNACK ngày " + TODAY.plusDays(2))
				.contains("trái cây").doesNotContain(pho.getId().toString());
	}

	private static Food unsaved(String name, String kcal, String proteinG, String kind) {
		Food f = new Food(name, "1 phần", new BigDecimal(kcal), new BigDecimal(proteinG), new BigDecimal("40"),
				new BigDecimal("8"), "https://nguon.test", kind);
		org.springframework.test.util.ReflectionTestUtils.setField(f, "id", UUID.randomUUID());
		return f;
	}

	@Test
	void propose_monChinhQuaNua_goiYMonChinhKhac() {
		UUID user = user();
		Food pho = food("Phở bò", "450");
		MealPlanRequest d = new MealPlanRequest(List.of(lunch(TODAY, pho.getId(), null),
				lunch(TODAY.plusDays(1), pho.getId(), null), lunch(TODAY.plusDays(2), pho.getId(), null)));

		String error = errorOf(user, d);

		assertThat(idsIn(error)).isNotEmpty().doesNotContain(pho.getId())
				.allSatisfy(id -> assertThat(foods.findById(id).orElseThrow().getKind()).isEqualTo("MAIN"));
		// Eval 12-31 vòng 20: "ví dụ" thì mô hình chọn món khác cũng đủ số ngày, đổi qua đổi lại tới lúc hết giờ.
		assertThat(error).contains("đổi sang " + idsIn(error).get(0));
	}
}
