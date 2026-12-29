package com.fitness.profile.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.profile.dto.BodyMetricRequest;
import com.fitness.profile.dto.BodyMetricResponse;
import com.fitness.profile.dto.ProfilePatchRequest;
import com.fitness.profile.dto.ProfileResponse;
import com.fitness.profile.entity.Profile;
import com.fitness.profile.repository.ProfileRepository;
import com.fitness.support.PostgresIntegrationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

/** A2–A6 §4 ke-hoach-chi-tiet-chuc-nang-v1.md — onboarding lưu từng bước, bỏ dở quay lại tiếp được. */
class ProfileControllerIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private ProfileRepository profiles;

	@Test
	void onboarding_savesStepByStep_andResumes() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		// Chưa có dòng profiles: trả hồ sơ rỗng ở bước đầu, KHÔNG 404 — nếu 404 thì
		// màn onboarding không biết mở ở bước nào.
		var initial = get(headers);
		assertThat(initial.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(initial.getBody().onboardingStep()).isEqualTo("DISCLAIMER");
		assertThat(initial.getBody().disclaimerAt()).isNull();

		patch(headers, new ProfilePatchRequest(null, null, null, null, null, null, true, "BODY", null));
		patch(headers, new ProfilePatchRequest(null, null, null, null, (short) 1995, "F", null, "GOAL", null));
		patch(headers, new ProfilePatchRequest("MUSCLE", null, null, null, null, null, null, "EQUIPMENT", null));
		patch(headers, new ProfilePatchRequest(
				null, null, null, List.of("BARBELL_RACK", "BENCH"), null, null, null, "EXPERIENCE", null));
		var last = patch(headers, new ProfilePatchRequest("MUSCLE", "LT_1Y", (short) 4, null, null, null, null, "DONE", null));

		// Bước sau không được xoá dữ liệu bước trước (null = giữ nguyên).
		assertThat(last.getBody().goal()).isEqualTo("MUSCLE");
		assertThat(last.getBody().birthYear()).isEqualTo((short) 1995);
		assertThat(last.getBody().equipment()).containsExactlyInAnyOrder("BARBELL_RACK", "BENCH");
		assertThat(last.getBody().sessionsPerWeek()).isEqualTo((short) 4);
		assertThat(last.getBody().disclaimerAt()).isNotNull();
		assertThat(last.getBody().onboardingStep()).isEqualTo("DONE");
	}

	@Test
	void bodyMetrics_sameDayOverwrites_andShowsAsLatest() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		post(headers, new BodyMetricRequest(new BigDecimal("172.0"), new BigDecimal("70.00"), null, null, null, null));
		post(headers, new BodyMetricRequest(null, new BigDecimal("69.50"), null, null, null, null));

		var profile = get(headers).getBody();
		assertThat(profile.latestBodyMetric().weightKg()).isEqualByComparingTo("69.50");
		// heightCm không gửi lần hai → giữ nguyên, không bị xoá
		assertThat(profile.latestBodyMetric().heightCm()).isEqualByComparingTo("172.0");
	}

	@Test
	void latestBodyMetric_takesEachValueFromItsOwnLatestMeasurement() {
		// Màn Lịch sử cân nặng chỉ gửi cân nặng. Cập nhật vào ngày mới không được làm mất chiều
		// cao đã khai (code-reviewer 09-29 #3).
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		post(me, new BodyMetricRequest(new BigDecimal("172.0"), new BigDecimal("74.20"), null, null, null, LocalDate.of(2026, 8, 4)));
		post(me, new BodyMetricRequest(null, new BigDecimal("72.50"), null, null, null, LocalDate.of(2026, 9, 25)));

		var latest = get(me).getBody().latestBodyMetric();
		assertThat(latest.weightKg()).isEqualByComparingTo("72.50");
		assertThat(latest.heightCm()).isEqualByComparingTo("172.0");
		assertThat(latest.measuredOn()).isEqualTo(LocalDate.of(2026, 9, 25));
	}

	@Test
	void bodyMetric_outOfRange_rejected() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		var resp = rest.exchange("/api/v1/me/body-metrics", HttpMethod.POST,
				new HttpEntity<>(new BodyMetricRequest(null, new BigDecimal("-72"), null, null, null, null), me), String.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void bodyMetricHistory_newestFirst_onlyCallersRows() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		post(me, new BodyMetricRequest(null, new BigDecimal("74.20"), null, null, null, LocalDate.of(2026, 8, 4)));
		post(me, new BodyMetricRequest(null, new BigDecimal("72.50"), null, null, null, LocalDate.of(2026, 9, 25)));
		post(newAuthedUser(Role.USER).headers(), new BodyMetricRequest(null, new BigDecimal("99.00"), null, null, null, null));

		var resp = rest.exchange("/api/v1/me/body-metrics", HttpMethod.GET, new HttpEntity<>(me),
				BodyMetricResponse[].class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(resp.getBody()).extracting(BodyMetricResponse::measuredOn)
				.containsExactly(LocalDate.of(2026, 9, 25), LocalDate.of(2026, 8, 4));
	}

	@Test
	void profile_returnsFullNameFromRegistration() {
		AuthedUser me = newAuthedUser(Role.USER);
		Profile profile = new Profile(me.userId());
		profile.applyRegistration("Minh Anh", "0900000000");
		profiles.save(profile);

		assertThat(get(me.headers()).getBody().fullName()).isEqualTo("Minh Anh");
	}

	@Test
	void sessionsPerWeek_outOfRange_rejected() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();
		var resp = rest.exchange("/api/v1/me/profile", HttpMethod.PATCH,
				new HttpEntity<>(new ProfilePatchRequest(null, null, (short) 9, null, null, null, null, null, null), headers),
				String.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void soDoVong_luuVaTraSoMoiNhatTungChiSo() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		postRaw(me, Map.of("waistCm", 82, "neckCm", 38));
		postRaw(me, Map.of("weightKg", 68));

		var latest = get(me).getBody().latestBodyMetric();
		assertThat(latest.waistCm()).isEqualByComparingTo("82");
		assertThat(latest.neckCm()).isEqualByComparingTo("38");
		assertThat(latest.weightKg()).isEqualByComparingTo("68");
		assertThat(latest.hipCm()).isNull();
	}

	@Test
	void soDoVong_ngoaiKhoang_400() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		for (Map<String, Object> body : List.<Map<String, Object>>of(
				Map.of("waistCm", 39), Map.of("neckCm", 71), Map.of("hipCm", 201))) {
			var resp = rest.exchange("/api/v1/me/body-metrics", HttpMethod.POST, new HttpEntity<>(body, me),
					String.class);
			assertThat(resp.getStatusCode()).as(body.toString()).isEqualTo(HttpStatus.BAD_REQUEST);
		}
	}

	@Test
	void doiHoTen_trimVaLuu() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		var resp = rest.exchange("/api/v1/me/profile", HttpMethod.PATCH,
				new HttpEntity<>(Map.of("fullName", "  Minh Anh "), me), ProfileResponse.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(resp.getBody().fullName()).isEqualTo("Minh Anh");
	}

	@Test
	void doiHoTen_trang_400() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		var resp = rest.exchange("/api/v1/me/profile", HttpMethod.PATCH,
				new HttpEntity<>(Map.of("fullName", "   "), me), String.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(resp.getBody()).contains("Họ tên từ 2 đến 100 ký tự");
	}

	@Test
	void hoSo_coBodyFat() {
		HttpHeaders me = newAuthedUser(Role.USER).headers();
		rest.exchange("/api/v1/me/profile", HttpMethod.PATCH, new HttpEntity<>(Map.of("gender", "M"), me),
				ProfileResponse.class);
		postRaw(me, Map.of("heightCm", 172, "waistCm", 82, "neckCm", 38));

		var bodyFat = get(me).getBody().bodyFat();
		assertThat(bodyFat.pct()).isEqualTo(15);
		assertThat(bodyFat.status()).isEqualTo("OK");
	}

	private void postRaw(HttpHeaders headers, Map<String, Object> body) {
		var resp = rest.exchange("/api/v1/me/body-metrics", HttpMethod.POST,
				new HttpEntity<>(body, headers), Void.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
	}

	private org.springframework.http.ResponseEntity<ProfileResponse> get(HttpHeaders headers) {
		return rest.exchange("/api/v1/me/profile", HttpMethod.GET, new HttpEntity<>(headers), ProfileResponse.class);
	}

	private org.springframework.http.ResponseEntity<ProfileResponse> patch(
			HttpHeaders headers, ProfilePatchRequest body) {
		var resp = rest.exchange("/api/v1/me/profile", HttpMethod.PATCH,
				new HttpEntity<>(body, headers), ProfileResponse.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
		return resp;
	}

	private void post(HttpHeaders headers, BodyMetricRequest body) {
		var resp = rest.exchange("/api/v1/me/body-metrics", HttpMethod.POST,
				new HttpEntity<>(body, headers), Void.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
	}
}
