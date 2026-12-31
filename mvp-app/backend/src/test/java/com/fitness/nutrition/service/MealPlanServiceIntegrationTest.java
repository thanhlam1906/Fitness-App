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
				.hasMessageContaining("bữa LUNCH ngày " + TODAY.plusDays(2))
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

	/** Eval 12-30 M01: bữa tối chỉ có Nước cam ép, code tăng lên 3 ly cho đủ calo. */
	@Test
	void propose_buaChiMonNhe_loi() {
		UUID user = user();
		Food juice = food("Nước cam ép", "110");

		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "LUNCH", List.of(juice.getId()), List.of()), TODAY))
				.isInstanceOf(MealPlanInvalidException.class).hasMessageContaining(juice.getNameVi())
				.hasMessageContaining("quá ít");
	}

	/** Eval 12-30 vòng 5: mỗi lần báo một lỗi, mô hình sửa chỗ này vấp chỗ khác, gọi lại mấy chục lần. */
	@Test
	void propose_nhieuLoi_baoMotLan() {
		UUID user = user();
		Food juice = food("Nước cam ép", "110");
		Food pho = food("Phở bò", "450");
		// Hai ngày đầu bữa trưa chỉ có nước cam, ngày thứ ba có thêm phở: nước cam ở cả 3 ngày, quá 2.
		MealPlanRequest d = new MealPlanRequest(List.of(lunch(TODAY, juice.getId(), null),
				lunch(TODAY.plusDays(1), juice.getId(), null),
				new MealPlanRequest.DayRequest(TODAY.plusDays(2), List.of(new MealPlanRequest.MealRequest("LUNCH",
						List.of(new MealPlanRequest.ItemRequest(juice.getId(), null),
								new MealPlanRequest.ItemRequest(pho.getId(), null)))), List.of())));

		assertThatThrownBy(() -> plans.propose(user, d, TODAY)).isInstanceOf(MealPlanInvalidException.class)
				.hasMessageContaining(TODAY.toString()).hasMessageContaining(TODAY.plusDays(1).toString())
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
		assertThat(d.added()).hasSize(3).allSatisfy(l -> assertThat(l.entryId()).isNull());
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

	// ── Loại món (12-31): thẻ tuần có bữa tối 3 lon Pepsi, bữa trưa 3 ly trà sữa, bữa sáng chỉ chuối với dưa hấu ──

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

		assertThat(plans.propose(user, d, TODAY).days().get(0).added()).hasSize(2);
	}

	@Test
	void propose_buaChinhKhongCoMonChinh_loi() {
		UUID user = user();
		Food chicken = food("Ức gà", "165", "SIDE");
		Food egg = food("Trứng", "70", "SIDE");

		assertThatThrownBy(() -> plans.propose(user, draft(TODAY, "BREAKFAST", List.of(chicken.getId(), egg.getId()),
				List.of()), TODAY)).isInstanceOf(MealPlanInvalidException.class).hasMessageContaining("món chính");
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
				.added().get(0).servings()).isEqualByComparingTo("2");
	}
}
