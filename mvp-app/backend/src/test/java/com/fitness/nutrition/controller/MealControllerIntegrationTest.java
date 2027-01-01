package com.fitness.nutrition.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.FoodRequest;
import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealCopyRequest;
import com.fitness.nutrition.dto.MealDayResponse;
import com.fitness.nutrition.dto.MealEntryResponse;
import com.fitness.nutrition.dto.MealHistoryResponse;
import com.fitness.nutrition.dto.MealPatchRequest;
import com.fitness.support.PostgresIntegrationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/** Thực đơn theo ngày (design-thuc-don-v1 §7). */
class MealControllerIntegrationTest extends PostgresIntegrationTest {

	/** Luôn 30 tuổi, để số mong đợi không đổi theo năm chạy test. */
	private static final int BIRTH_YEAR = java.time.LocalDate.now().getYear() - 30;

	private static final LocalDate DAY = LocalDate.of(2026, 12, 1);

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private JdbcTemplate jdbc;

	private UUID food(String name, String kcal) {
		return jdbc.queryForObject("""
				INSERT INTO foods (name_vi, portion_label, kcal, protein_g, carb_g, fat_g, source)
				VALUES (?, '1 phần', ?, 10, 20, 5, 'https://nguon.test') RETURNING id""", UUID.class,
				name + " " + UUID.randomUUID(), new BigDecimal(kcal));
	}

	private static MealAddRequest.ItemRequest item(String meal, UUID foodId, String servings, boolean eaten) {
		return new MealAddRequest.ItemRequest(meal, foodId, new BigDecimal(servings), eaten);
	}

	private List<MealEntryResponse> add(HttpHeaders user, LocalDate date, MealAddRequest.ItemRequest... items) {
		var response = rest.exchange("/api/v1/meals", HttpMethod.POST,
				new HttpEntity<>(new MealAddRequest(date, List.of(items)), user), MealEntryResponse[].class);
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		return List.of(response.getBody());
	}

	private MealDayResponse day(HttpHeaders user, LocalDate date) {
		var response = rest.exchange("/api/v1/meals?date=" + date, HttpMethod.GET, new HttpEntity<>(user),
				MealDayResponse.class);
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
		return response.getBody();
	}

	private int postStatus(HttpHeaders user, MealAddRequest.ItemRequest item) {
		return rest.exchange("/api/v1/meals", HttpMethod.POST,
				new HttpEntity<>(new MealAddRequest(DAY, List.of(item)), user), Map.class).getStatusCode().value();
	}

	@Test
	void them2Mon_tongDuKienVaDaAn() {
		HttpHeaders user = newAuthedUser(Role.USER).headers();
		add(user, DAY, item("DINNER", food("Phở bò", "450"), "1", false), item("SNACK", food("Trà sữa", "300"), "1.5", true));

		MealDayResponse d = day(user, DAY);

		assertThat(d.entries()).hasSize(2);
		assertThat(d.planned().kcal()).isEqualTo(900);
		assertThat(d.eaten().kcal()).isEqualTo(450);
		// 10 g đạm × (1 + 1,5) khẩu phần
		assertThat(d.planned().proteinG()).isEqualTo(25);
	}

	@Test
	void ganMonDaXoa_bi400() {
		HttpHeaders user = newAuthedUser(Role.USER).headers();
		UUID id = food("Bánh pía", "380");
		jdbc.update("UPDATE foods SET active = false WHERE id = ?", id);

		assertThat(postStatus(user, item("LUNCH", id, "1", false))).isEqualTo(400);
	}

	@Test
	void khauPhan0_3_bi400() {
		assertThat(postStatus(newAuthedUser(Role.USER).headers(), item("LUNCH", food("Xôi", "300"), "0.3", false)))
				.isEqualTo(400);
	}

	@Test
	void khauPhan10_5_bi400() {
		assertThat(postStatus(newAuthedUser(Role.USER).headers(), item("LUNCH", food("Xôi", "300"), "10.5", false)))
				.isEqualTo(400);
	}

	@Test
	void khauPhanLe0_7_bi400() {
		assertThat(postStatus(newAuthedUser(Role.USER).headers(), item("LUNCH", food("Xôi", "300"), "0.7", false)))
				.isEqualTo(400);
	}

	@Test
	void buaLa_bi400() {
		assertThat(postStatus(newAuthedUser(Role.USER).headers(), item("BRUNCH", food("Xôi", "300"), "1", false)))
				.isEqualTo(400);
	}

	@Test
	void adminSuaMonSauKhiThem_ngayCuGiuSoCu() {
		HttpHeaders user = newAuthedUser(Role.USER).headers();
		UUID id = food("Phở bò", "450");
		add(user, DAY, item("LUNCH", id, "1", true));
		String originalName = jdbc.queryForObject("SELECT name_vi FROM foods WHERE id = ?", String.class, id);

		HttpHeaders admin = newAuthedUser(Role.ADMIN).headers();
		rest.exchange("/api/v1/admin/foods/" + id, HttpMethod.PUT, new HttpEntity<>(new FoodRequest("Phở đổi tên "
				+ UUID.randomUUID(), "1 tô", new BigDecimal("500"), BigDecimal.TEN, BigDecimal.TEN, BigDecimal.ONE,
				"https://nguon.test", "MAIN"), admin), Map.class);
		rest.exchange("/api/v1/admin/foods/" + id, HttpMethod.DELETE, new HttpEntity<>(admin), Map.class);

		MealDayResponse d = day(user, DAY);
		assertThat(d.entries().get(0).foodName()).isEqualTo(originalName);
		assertThat(d.eaten().kcal()).isEqualTo(450);
	}

	@Test
	void suaDongCuaNguoiKhac_404() {
		UUID entry = add(newAuthedUser(Role.USER).headers(), DAY, item("LUNCH", food("Bún chả", "500"), "1", false))
				.get(0).id();

		var response = rest.exchange("/api/v1/meals/" + entry, HttpMethod.PATCH,
				new HttpEntity<>(new MealPatchRequest(null, null, true), newAuthedUser(Role.USER).headers()), Map.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void xoaDongCuaNguoiKhac_404() {
		UUID entry = add(newAuthedUser(Role.USER).headers(), DAY, item("LUNCH", food("Bún chả", "500"), "1", false))
				.get(0).id();

		var response = rest.exchange("/api/v1/meals/" + entry, HttpMethod.DELETE,
				new HttpEntity<>(newAuthedUser(Role.USER).headers()), Map.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void suaKhauPhanVaDanhDau_xoa() {
		HttpHeaders user = newAuthedUser(Role.USER).headers();
		UUID entry = add(user, DAY, item("LUNCH", food("Cơm tấm", "600"), "1", false)).get(0).id();

		var patched = rest.exchange("/api/v1/meals/" + entry, HttpMethod.PATCH,
				new HttpEntity<>(new MealPatchRequest(new BigDecimal("2"), "DINNER", true), user), MealEntryResponse.class);
		assertThat(patched.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(day(user, DAY).eaten().kcal()).isEqualTo(1200);
		assertThat(day(user, DAY).entries().get(0).meal()).isEqualTo("DINNER");

		var deleted = rest.exchange("/api/v1/meals/" + entry, HttpMethod.DELETE, new HttpEntity<>(user), Void.class);
		assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
		assertThat(day(user, DAY).entries()).isEmpty();
	}

	@Test
	void chepNgay_themKhongXoa_chuaDanhDau() {
		HttpHeaders user = newAuthedUser(Role.USER).headers();
		LocalDate from = DAY.minusDays(1);
		add(user, from, item("BREAKFAST", food("Bánh mì", "420"), "1", true), item("LUNCH", food("Cơm gà", "600"), "1", false));
		add(user, DAY, item("DINNER", food("Phở gà", "420"), "1", true));

		var copied = rest.exchange("/api/v1/meals/copy", HttpMethod.POST,
				new HttpEntity<>(new MealCopyRequest(from, DAY), user), MealEntryResponse[].class);

		assertThat(copied.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		MealDayResponse d = day(user, DAY);
		assertThat(d.entries()).hasSize(3);
		assertThat(d.entries().stream().filter(MealEntryResponse::eaten)).hasSize(1);
		assertThat(d.planned().kcal()).isEqualTo(1440);
		assertThat(day(user, from).entries()).hasSize(2);
	}

	/** Review bảo mật 12-01: chép qua lại giữa hai ngày làm số dòng tăng vọt. Mỗi ngày tối đa 100 món. */
	@Test
	void ngayDaDu100Mon_themNua_bi400() {
		AuthedUser me = newAuthedUser(Role.USER);
		fill(me.userId(), DAY, 100);

		assertThat(postStatus(me.headers(), item("LUNCH", food("Xôi", "300"), "1", false))).isEqualTo(400);
	}

	@Test
	void chepVuotQua100_bi400_khongChepGi() {
		AuthedUser me = newAuthedUser(Role.USER);
		fill(me.userId(), DAY.minusDays(1), 60);
		fill(me.userId(), DAY, 60);

		var copied = rest.exchange("/api/v1/meals/copy", HttpMethod.POST,
				new HttpEntity<>(new MealCopyRequest(DAY.minusDays(1), DAY), me.headers()), Map.class);

		assertThat(copied.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(day(me.headers(), DAY).entries()).hasSize(60);
	}

	private MealHistoryResponse history(HttpHeaders user, int days) {
		var response = rest.exchange("/api/v1/meals/history?days=" + days, HttpMethod.GET, new HttpEntity<>(user),
				MealHistoryResponse.class);
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
		return response.getBody();
	}

	/** Biểu đồ mức ăn: chỉ tính món đã tích của chính mình; ngày chưa tích gì là null, không phải 0. */
	@Test
	void lichSuAn_tungNgayDenHomNay_ngayChuaTichTraNull() {
		AuthedUser me = newAuthedUser(Role.USER);
		fullProfile(me.userId());
		customTarget(me.userId(), 2200, 150, 60);
		LocalDate today = LocalDate.now();
		UUID pho = food("Phở bò", "450");
		add(me.headers(), today, item("LUNCH", pho, "2", true), item("DINNER", pho, "1", false));
		add(me.headers(), today.minusDays(6), item("LUNCH", pho, "1", true));
		add(me.headers(), today.minusDays(7), item("LUNCH", pho, "1", true));
		add(me.headers(), today.minusDays(3), item("LUNCH", pho, "1", false));
		add(newAuthedUser(Role.USER).headers(), today.minusDays(1), item("LUNCH", pho, "1", true));

		MealHistoryResponse week = history(me.headers(), 7);

		assertThat(week.targetKcal()).isEqualTo(2200);
		assertThat(week.days()).extracting(MealHistoryResponse.DayResponse::date)
				.containsExactlyElementsOf(today.minusDays(6).datesUntil(today.plusDays(1)).toList());
		assertThat(week.days()).extracting(MealHistoryResponse.DayResponse::eatenKcal)
				.containsExactly(450, null, null, null, null, null, 900);
		assertThat(history(me.headers(), 30).days()).hasSize(30).filteredOn(d -> d.eatenKcal() != null).hasSize(3);
	}

	@Test
	void lichSuAn_thieuHoSo_khongCoMuc_soNgayLaBi400() {
		HttpHeaders user = newAuthedUser(Role.USER).headers();

		assertThat(history(user, 7).targetKcal()).isNull();
		assertThat(rest.exchange("/api/v1/meals/history?days=14", HttpMethod.GET, new HttpEntity<>(user), Map.class)
				.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	/** Cân nặng lấy lần đo mới nhất có ghi cân nặng, chiều cao lấy lần mới nhất có ghi chiều cao. */
	@Test
	void canNangMoiNhat_chieuCaoLanGanNhatCoGhi() {
		AuthedUser me = newAuthedUser(Role.USER);
		jdbc.update("INSERT INTO profiles (user_id, goal, sessions_per_week, birth_year, gender) VALUES (?, 'GENERAL', 3, " + BIRTH_YEAR + ", 'M')",
				me.userId());
		jdbc.update("INSERT INTO body_metrics (user_id, height_cm, weight_kg, measured_on) VALUES (?, 175, 80, ?)",
				me.userId(), DAY.minusDays(30));
		jdbc.update("INSERT INTO body_metrics (user_id, height_cm, weight_kg, measured_on) VALUES (?, NULL, 70, ?)",
				me.userId(), DAY.minusDays(1));

		var target = day(me.headers(), DAY).target();

		assertThat(target.basis().weightKg()).isEqualByComparingTo("70");
		assertThat(target.basis().heightCm()).isEqualByComparingTo("175");
	}

	private void fullProfile(UUID userId) {
		jdbc.update("INSERT INTO profiles (user_id, goal, sessions_per_week, birth_year, gender) VALUES (?, 'MUSCLE', 4, " + BIRTH_YEAR + ", 'M')",
				userId);
		jdbc.update("INSERT INTO body_metrics (user_id, height_cm, weight_kg, measured_on) VALUES (?, 175, 70, ?)",
				userId, DAY.minusDays(1));
	}

	private void customTarget(UUID userId, Integer kcal, Integer protein, Integer fat) {
		jdbc.update("""
				INSERT INTO nutrition_settings (user_id, target_kcal, target_protein_g, target_fat_g) VALUES (?, ?, ?, ?)
				ON CONFLICT (user_id) DO UPDATE SET target_kcal = EXCLUDED.target_kcal,
				    target_protein_g = EXCLUDED.target_protein_g, target_fat_g = EXCLUDED.target_fat_g""",
				userId, kcal, protein, fat);
	}

	@Test
	void ngay_coMucTuDat_traKemGoiY() {
		AuthedUser me = newAuthedUser(Role.USER);
		fullProfile(me.userId());
		customTarget(me.userId(), 2200, 150, 60);

		var target = day(me.headers(), DAY).target();

		assertThat(target.kcal()).isEqualTo(2200);
		assertThat(target.proteinG()).isEqualTo(150);
		assertThat(target.fatG()).isEqualTo(60);
		assertThat(target.carbG()).isEqualTo(265);
		assertThat(target.custom()).isTrue();
		assertThat(target.suggested().kcal()).isEqualTo(2810);
	}

	@Test
	void ngay_thieuHoSo_vanCoMucTuDat() {
		AuthedUser me = newAuthedUser(Role.USER);
		customTarget(me.userId(), 2200, 150, 60);

		var target = day(me.headers(), DAY).target();
		assertThat(target.kcal()).isEqualTo(2200);
		assertThat(target.suggested()).isNull();

		customTarget(me.userId(), null, null, null);
		assertThat(day(me.headers(), DAY).target()).isNull();
	}

	@Test
	void ngay_coSoDoVong_dungKatch() {
		AuthedUser me = newAuthedUser(Role.USER);
		fullProfile(me.userId());
		// Cao 175, eo 80, cổ 38: 495 / (1,0324 − 0,19077 × log10(42) + 0,15456 × log10(175)) − 450 ≈ 12,9%
		jdbc.update("INSERT INTO body_metrics (user_id, waist_cm, neck_cm, measured_on) VALUES (?, 80, 38, ?)",
				me.userId(), DAY);

		var target = day(me.headers(), DAY).target();
		assertThat(target.basis().formula()).isEqualTo("KATCH");
		assertThat(target.basis().bodyFatPct()).isEqualTo(13);
	}

	private void fill(UUID userId, LocalDate date, int count) {
		UUID foodId = food("Món đầy", "100");
		jdbc.update("""
				INSERT INTO meal_entries (user_id, eat_date, meal, food_id, servings, eaten, food_name, portion_label,
				    kcal, protein_g, carb_g, fat_g)
				SELECT ?, ?, 'SNACK', ?, 1, false, 'Món đầy', '1 phần', 100, 1, 1, 1 FROM generate_series(1, ?)""",
				userId, date, foodId, count);
	}

	@Test
	void thieuHoSo_targetNull() {
		MealDayResponse d = day(newAuthedUser(Role.USER).headers(), DAY);

		assertThat(d.target()).isNull();
		assertThat(d.entries()).isEmpty();
		assertThat(d.planned().kcal()).isZero();
	}
}
