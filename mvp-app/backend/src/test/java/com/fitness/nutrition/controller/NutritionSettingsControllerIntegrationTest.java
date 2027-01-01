package com.fitness.nutrition.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.NutritionSettingsResponse;
import com.fitness.support.PostgresIntegrationTest;
import java.time.LocalDate;
import java.util.ArrayList;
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
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

/** Mục Dinh dưỡng trong Hồ sơ: mức ăn tự đặt, bữa ăn, Không ăn, Dị ứng (design-dinh-duong-v1 §7.1, §7.2). */
class NutritionSettingsControllerIntegrationTest extends PostgresIntegrationTest {

	/** Luôn 30 tuổi, để số mong đợi không đổi theo năm chạy test. */
	private static final int BIRTH_YEAR = java.time.LocalDate.now().getYear() - 30;

	private static final String URL = "/api/v1/nutrition/settings";

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private JdbcTemplate jdbc;

	private void profile(UUID userId, String gender) {
		jdbc.update("INSERT INTO profiles (user_id, goal, sessions_per_week, birth_year, gender) VALUES (?, 'MUSCLE', 4, " + BIRTH_YEAR + ", ?)",
				userId, gender);
		jdbc.update("INSERT INTO body_metrics (user_id, height_cm, weight_kg, measured_on) VALUES (?, 175, 70, ?)",
				userId, LocalDate.now().minusDays(1));
	}

	private <T> ResponseEntity<T> call(HttpHeaders me, HttpMethod method, String path, Object body, Class<T> type) {
		return rest.exchange(URL + path, method, new HttpEntity<>(body, me), type);
	}

	private NutritionSettingsResponse ok(ResponseEntity<NutritionSettingsResponse> resp) {
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
		return resp.getBody();
	}

	private static Map<String, Object> target(int kcal, int protein, int fat) {
		return Map.of("kcal", kcal, "proteinG", protein, "fatG", fat);
	}

	@Test
	void macDinh_duBonBua_danhSachRong() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();

		var s = ok(call(me, HttpMethod.GET, "", null, NutritionSettingsResponse.class));

		assertThat(s.meals()).containsExactly("BREAKFAST", "LUNCH", "DINNER", "SNACK");
		assertThat(s.avoid()).isEmpty();
		assertThat(s.allergies()).isEmpty();
		assertThat(s.minKcal()).isEqualTo(1200);
		assertThat(s.target()).isNull();
	}

	@Test
	void datMuc_traSoTuDatVaGoiY() {
		AuthedUser me = newAuthedUser(Role.USER);
		profile(me.userId(), "M");

		var s = ok(call(me.headers(), HttpMethod.PUT, "/target", target(2200, 150, 60), NutritionSettingsResponse.class));

		assertThat(s.target().kcal()).isEqualTo(2200);
		assertThat(s.target().carbG()).isEqualTo(265);
		assertThat(s.target().custom()).isTrue();
		assertThat(s.target().suggested().kcal()).isEqualTo(2810);
		assertThat(s.minKcal()).isEqualTo(1500);
	}

	@Test
	void datMuc_duoiSan_400() {
		AuthedUser man = newAuthedUser(Role.USER);
		profile(man.userId(), "M");
		var low = call(man.headers(), HttpMethod.PUT, "/target", target(1400, 100, 40), String.class);
		assertThat(low.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(low.getBody()).contains("Tối thiểu 1.500 calo");

		AuthedUser woman = newAuthedUser(Role.USER);
		profile(woman.userId(), "F");
		var lowF = call(woman.headers(), HttpMethod.PUT, "/target", target(1100, 80, 30), String.class);
		assertThat(lowF.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(lowF.getBody()).contains("Tối thiểu 1.200 calo");
	}

	@Test
	void datMuc_quaTran_400() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		var resp = call(me, HttpMethod.PUT, "/target", target(6001, 150, 60), String.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void datMuc_tinhBotAm_400() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		var resp = call(me, HttpMethod.PUT, "/target", target(1500, 300, 100), String.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(resp.getBody()).contains("Đạm và béo đã vượt số calo");
	}

	@Test
	void xoaMuc_veGoiY() {
		AuthedUser me = newAuthedUser(Role.USER);
		profile(me.userId(), "M");
		ok(call(me.headers(), HttpMethod.PUT, "/target", target(2200, 150, 60), NutritionSettingsResponse.class));

		var s = ok(call(me.headers(), HttpMethod.DELETE, "/target", null, NutritionSettingsResponse.class));

		assertThat(s.target().custom()).isFalse();
		assertThat(s.target().kcal()).isEqualTo(2810);
	}

	@Test
	void boBua_conItNhatMot() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		var none = call(me, HttpMethod.PATCH, "", Map.of("meals", List.of()), String.class);
		assertThat(none.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(none.getBody()).contains("Chọn ít nhất một bữa");

		var bad = call(me, HttpMethod.PATCH, "", Map.of("meals", List.of("LUNCH", "XX")), String.class);
		assertThat(bad.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(bad.getBody()).contains("Bữa không hợp lệ");

		var s = ok(call(me, HttpMethod.PATCH, "", Map.of("meals", List.of("LUNCH", "DINNER")),
				NutritionSettingsResponse.class));
		assertThat(s.meals()).containsExactly("LUNCH", "DINNER");
	}

	@Test
	void khongAn_trimBoTrungKhongPhanBietHoa() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();

		var s = ok(call(me, HttpMethod.PATCH, "", Map.of("avoid", List.of(" Thịt heo ", "thịt heo", "Hải sản")),
				NutritionSettingsResponse.class));

		assertThat(s.avoid()).containsExactly("Thịt heo", "Hải sản");
		// Gửi lại mục đã có, khác hoa thường: không lỗi, danh sách không đổi.
		var again = ok(call(me, HttpMethod.PATCH, "", Map.of("avoid", List.of("Thịt heo", "Hải sản", "THỊT HEO")),
				NutritionSettingsResponse.class));
		assertThat(again.avoid()).containsExactly("Thịt heo", "Hải sản");
	}

	@Test
	void khongAn_quaGioiHan_400() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		List<String> many = new ArrayList<>();
		for (int i = 1; i <= 21; i++) {
			many.add("Món " + i);
		}
		var tooMany = call(me, HttpMethod.PATCH, "", Map.of("avoid", many), String.class);
		assertThat(tooMany.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(tooMany.getBody()).contains("Tối đa 20 mục");

		var tooLong = call(me, HttpMethod.PATCH, "", Map.of("allergies", List.of("a".repeat(41))), String.class);
		assertThat(tooLong.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(tooLong.getBody()).contains("Mỗi mục từ 1 đến 40 ký tự");
	}
}
