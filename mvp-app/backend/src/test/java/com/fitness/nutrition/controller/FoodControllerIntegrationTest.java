package com.fitness.nutrition.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.FoodRequest;
import com.fitness.nutrition.dto.FoodResponse;
import com.fitness.support.PostgresIntegrationTest;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

/** Danh sách món do admin quản lý (design-thuc-don-v1 §5.3); người tập chỉ thấy món đang bật. */
class FoodControllerIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private TestRestTemplate rest;

	static FoodRequest request(String name) {
		return new FoodRequest(name, "1 tô", new BigDecimal("450"), new BigDecimal("27"), new BigDecimal("54"),
				new BigDecimal("13"), "https://nguon.test/" + name, "MAIN");
	}

	private HttpHeaders adminHeaders() {
		return newAuthedUser(Role.ADMIN).headers();
	}

	private FoodResponse create(HttpHeaders admin, FoodRequest request) {
		var response = rest.exchange("/api/v1/admin/foods", HttpMethod.POST, new HttpEntity<>(request, admin),
				FoodResponse.class);
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		return response.getBody();
	}

	@Test
	void nguoiTap_layDanhSach_chiMonDangBat() {
		HttpHeaders admin = adminHeaders();
		String suffix = UUID.randomUUID().toString();
		FoodResponse kept = create(admin, request("Phở bò " + suffix));
		FoodResponse hidden = create(admin, request("Phở gà " + suffix));
		rest.exchange("/api/v1/admin/foods/" + hidden.id(), HttpMethod.DELETE, new HttpEntity<>(admin), FoodResponse.class);

		var response = rest.exchange("/api/v1/foods", HttpMethod.GET,
				new HttpEntity<>(newAuthedUser(Role.USER).headers()), FoodResponse[].class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(Arrays.stream(response.getBody()).map(FoodResponse::id)).contains(kept.id()).doesNotContain(hidden.id());
	}

	@Test
	void admin_taoSuaXoa() {
		HttpHeaders admin = adminHeaders();
		FoodResponse created = create(admin, request("Cơm tấm " + UUID.randomUUID()));
		assertThat(created.kcal()).isEqualByComparingTo("450");
		assertThat(created.active()).isTrue();

		FoodRequest changed = new FoodRequest(created.nameVi(), "1 đĩa", new BigDecimal("630"), new BigDecimal("29"),
				new BigDecimal("78"), new BigDecimal("22"), "https://nguon.test/com-tam", "MAIN");
		var updated = rest.exchange("/api/v1/admin/foods/" + created.id(), HttpMethod.PUT,
				new HttpEntity<>(changed, admin), FoodResponse.class);
		assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(updated.getBody().kcal()).isEqualByComparingTo("630");
		assertThat(updated.getBody().portionLabel()).isEqualTo("1 đĩa");

		var deleted = rest.exchange("/api/v1/admin/foods/" + created.id(), HttpMethod.DELETE, new HttpEntity<>(admin),
				FoodResponse.class);
		assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(deleted.getBody().active()).isFalse();

		var all = rest.exchange("/api/v1/admin/foods", HttpMethod.GET, new HttpEntity<>(admin), FoodResponse[].class);
		assertThat(Arrays.stream(all.getBody()).filter(f -> f.id().equals(created.id())).findFirst().orElseThrow()
				.active()).isFalse();
	}

	/** Review 12-01: admin xoá nhầm thì tạo lại cùng tên là bật lại món đó (tên là UNIQUE). */
	@Test
	void taoLaiMonDaXoa_batLai() {
		HttpHeaders admin = adminHeaders();
		String name = "Bún riêu " + UUID.randomUUID();
		FoodResponse first = create(admin, request(name));
		rest.exchange("/api/v1/admin/foods/" + first.id(), HttpMethod.DELETE, new HttpEntity<>(admin), FoodResponse.class);

		FoodRequest again = new FoodRequest(name, "1 tô", new BigDecimal("480"), BigDecimal.TEN, BigDecimal.TEN,
				BigDecimal.ONE, "https://nguon.test/moi", "MAIN");
		FoodResponse back = create(admin, again);

		assertThat(back.id()).isEqualTo(first.id());
		assertThat(back.active()).isTrue();
		assertThat(back.kcal()).isEqualByComparingTo("480");
	}

	@Test
	void nguoiTapGoiApiAdmin_403() {
		var response = rest.exchange("/api/v1/admin/foods", HttpMethod.POST,
				new HttpEntity<>(request("Bún chả " + UUID.randomUUID()), newAuthedUser(Role.USER).headers()), Map.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
	}

	@Test
	void trungTen_bi409() {
		HttpHeaders admin = adminHeaders();
		String name = "Bánh mì " + UUID.randomUUID();
		create(admin, request(name));

		var response = rest.exchange("/api/v1/admin/foods", HttpMethod.POST, new HttpEntity<>(request(name), admin),
				Map.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
	}

	@Test
	void soAm_bi400() {
		FoodRequest bad = new FoodRequest("Xôi " + UUID.randomUUID(), "1 gói", new BigDecimal("-1"), BigDecimal.ONE,
				BigDecimal.ONE, BigDecimal.ONE, "https://nguon.test/xoi", "MAIN");

		var response = rest.exchange("/api/v1/admin/foods", HttpMethod.POST, new HttpEntity<>(bad, adminHeaders()),
				Map.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void thieuNguon_bi400() {
		FoodRequest bad = new FoodRequest("Bún bò " + UUID.randomUUID(), "1 tô", BigDecimal.TEN, BigDecimal.ONE,
				BigDecimal.ONE, BigDecimal.ONE, " ", "MAIN");

		var response = rest.exchange("/api/v1/admin/foods", HttpMethod.POST, new HttpEntity<>(bad, adminHeaders()),
				Map.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void loaiMon_luuVaSua_loaiLa_bi400() {
		HttpHeaders admin = adminHeaders();
		String name = "Sinh tố bơ " + UUID.randomUUID();
		FoodResponse created = create(admin, new FoodRequest(name, "1 ly", new BigDecimal("250"), BigDecimal.ONE,
				BigDecimal.TEN, BigDecimal.ONE, "https://nguon.test/sinh-to", "DRINK"));
		assertThat(created.kind()).isEqualTo("DRINK");

		var updated = rest.exchange("/api/v1/admin/foods/" + created.id(), HttpMethod.PUT, new HttpEntity<>(
				new FoodRequest(name, "1 ly", new BigDecimal("250"), BigDecimal.ONE, BigDecimal.TEN, BigDecimal.ONE,
						"https://nguon.test/sinh-to", "SWEET"), admin), FoodResponse.class);
		assertThat(updated.getBody().kind()).isEqualTo("SWEET");

		var bad = rest.exchange("/api/v1/admin/foods", HttpMethod.POST, new HttpEntity<>(new FoodRequest(
				"Nước ngọt " + UUID.randomUUID(), "1 lon", BigDecimal.TEN, BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ONE,
				"https://nguon.test/nuoc-ngot", "SODA"), admin), Map.class);
		assertThat(bad.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	/** V32: nguyên liệu để trợ lý tránh món dính Không ăn, Dị ứng dù tên món không ghi. Bỏ trống thì là chuỗi rỗng. */
	@Test
	void nguyenLieu_luuVaSua_boTrongLaRong() {
		HttpHeaders admin = adminHeaders();
		String name = "Bánh mì " + UUID.randomUUID();
		FoodResponse created = create(admin, new FoodRequest(name, "1 ổ", new BigDecimal("380"), BigDecimal.TEN,
				BigDecimal.TEN, BigDecimal.ONE, "https://nguon.test/banh-mi", "MAIN", " bột mì, thịt heo "));
		assertThat(created.ingredients()).isEqualTo("bột mì, thịt heo");

		var updated = rest.exchange("/api/v1/admin/foods/" + created.id(), HttpMethod.PUT, new HttpEntity<>(
				new FoodRequest(name, "1 ổ", new BigDecimal("380"), BigDecimal.TEN, BigDecimal.TEN, BigDecimal.ONE,
						"https://nguon.test/banh-mi", "MAIN", null), admin), FoodResponse.class);
		assertThat(updated.getBody().ingredients()).isEmpty();

		var tooLong = rest.exchange("/api/v1/admin/foods", HttpMethod.POST, new HttpEntity<>(new FoodRequest(
				"Bánh mì dài " + UUID.randomUUID(), "1 ổ", BigDecimal.TEN, BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ONE,
				"https://nguon.test/banh-mi", "MAIN", "x".repeat(301)), admin), Map.class);
		assertThat(tooLong.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}
}
