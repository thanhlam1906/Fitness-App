package com.fitness.stretch.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.stretch.dto.StretchDayResponse;
import com.fitness.stretch.dto.StretchDoneRequest;
import com.fitness.stretch.dto.StretchResponse;
import com.fitness.support.PostgresIntegrationTest;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

/** doc/design-gian-co-ngay-nghi-v1.md: khối giãn cơ ngày nghỉ, tích lưu máy chủ theo ngày. */
class StretchControllerIntegrationTest extends PostgresIntegrationTest {

	private static final LocalDate DAY = LocalDate.of(2026, 12, 30);

	@Autowired
	private TestRestTemplate rest;

	@Test
	void ngayChuaGian_namBaiDungThuTu_tenTiengViet_chuaTich() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		StretchDayResponse day = get(headers, DAY).getBody();

		assertThat(day.items()).extracting(StretchResponse::slug).containsExactly(
				"hamstring-stretch", "lying-side-quads-stretch", "seated-glute-stretch",
				"chest-and-front-of-shoulder-stretch", "kneeling-lat-stretch");
		assertThat(day.items()).extracting(StretchResponse::name).containsExactly(
				"Giãn đùi sau", "Giãn đùi trước nằm nghiêng", "Giãn mông ngồi",
				"Giãn ngực và vai trước", "Giãn lưng xô quỳ gối");
		assertThat(day.items()).extracting(StretchResponse::perSide).containsExactly(true, true, true, false, true);
		assertThat(day.items()).allSatisfy(s -> {
			assertThat(s.holdSeconds()).isEqualTo(30);
			assertThat(s.done()).isFalse();
			assertThat(s.steps()).isNotEmpty();
		});
	}

	@Test
	void cachLam_khopAnhDong_baBaiV20TaSaiDaVietLai() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		var steps = get(headers, DAY).getBody().items().stream()
				.collect(java.util.stream.Collectors.toMap(StretchResponse::slug, StretchResponse::steps));

		// Ảnh: nằm ngửa ôm sau đùi rồi duỗi chân lên trần (chữ V20 bảo đứng gập hông).
		assertThat(steps.get("hamstring-stretch").get(0)).startsWith("Nằm ngửa");
		// Ảnh: đứng cầm gậy đưa từ hông qua đầu (chữ V20 bảo bắt chéo tay ra trước).
		assertThat(steps.get("chest-and-front-of-shoulder-stretch")).anyMatch(s -> s.contains("gậy"));
		// Ảnh: quỳ bốn điểm, ngồi lùi về gót, một tay với ra trước (chữ V20 bảo duỗi tay lên đầu nghiêng người).
		assertThat(steps.get("kneeling-lat-stretch").get(0)).startsWith("Quỳ bốn điểm");
		// Bài đã khớp ảnh thì giữ nguyên.
		assertThat(steps.get("seated-glute-stretch").get(0)).startsWith("Ngồi trên sàn");
	}

	@Test
	void danhDauXong_chiTichDungBaiDungNgay_ghiHaiLanVanMotTich() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		assertThat(post(headers, new StretchDoneRequest(DAY, "seated-glute-stretch")).getStatusCode())
				.isEqualTo(HttpStatus.NO_CONTENT);
		// Bấm lại (mạng chập chờn gửi hai lần, hoặc Làm lại) không lỗi.
		assertThat(post(headers, new StretchDoneRequest(DAY, "seated-glute-stretch")).getStatusCode())
				.isEqualTo(HttpStatus.NO_CONTENT);

		assertThat(get(headers, DAY).getBody().items())
				.filteredOn(StretchResponse::done).extracting(StretchResponse::slug)
				.containsExactly("seated-glute-stretch");
		// Hôm sau là ngày mới: chưa tích gì.
		assertThat(get(headers, DAY.plusDays(1)).getBody().items()).noneMatch(StretchResponse::done);
	}

	@Test
	void tichCuaNguoiKhac_khongHienVoiMinh() {
		HttpHeaders mine = newAuthedUser(Role.USER).headers();
		HttpHeaders other = newAuthedUser(Role.USER).headers();

		post(other, new StretchDoneRequest(DAY, "hamstring-stretch"));

		assertThat(get(mine, DAY).getBody().items()).noneMatch(StretchResponse::done);
	}

	@Test
	void maNgoaiDanhSach_404() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		// Bài có thật trong kho nhưng không thuộc 5 bài giãn: không cho ghi.
		assertThat(post(headers, new StretchDoneRequest(DAY, "barbell-back-squat")).getStatusCode())
				.isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void thieuNgay_400() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		assertThat(post(headers, new StretchDoneRequest(null, "hamstring-stretch")).getStatusCode())
				.isEqualTo(HttpStatus.BAD_REQUEST);
	}

	private ResponseEntity<StretchDayResponse> get(HttpHeaders headers, LocalDate date) {
		return rest.exchange("/api/v1/stretches?date=" + date, HttpMethod.GET, new HttpEntity<>(headers),
				StretchDayResponse.class);
	}

	private ResponseEntity<Void> post(HttpHeaders headers, StretchDoneRequest body) {
		return rest.exchange("/api/v1/stretches/done", HttpMethod.POST, new HttpEntity<>(body, headers), Void.class);
	}
}
