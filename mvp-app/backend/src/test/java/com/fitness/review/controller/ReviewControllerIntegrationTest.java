package com.fitness.review.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.review.dto.ReviewResponse;
import com.fitness.review.repository.VideoClipRepository;
import com.fitness.review.service.ReviewService;
import com.fitness.support.PostgresIntegrationTest;
import jakarta.persistence.EntityManagerFactory;
import java.nio.file.Files;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

/**
 * Khối C, C4 §6.2 ke-hoach-chi-tiet-chuc-nang-v1.md — gửi clip, opt-in bắt buộc, giới hạn lượt/tuần.
 * Màn camera và chọn lại bài: doc/design-cham-form-llm-v1.md §5.
 */
@TestPropertySource(properties = {"app.review-weekly-limit=2", "app.review-detect-weekly-limit=3"})
class ReviewControllerIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private ExerciseRepository exercises;
	@Autowired
	private VideoClipRepository clips;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private ReviewService reviewService;
	@Autowired
	private EntityManagerFactory emf;

	@Test
	void submit_withOptIn_queuesPendingRequestAndStoresClip() throws Exception {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();
		Exercise squat = exercises.findBySlug("barbell-back-squat").orElseThrow();

		var response = submit(headers, squat.getId(), true, 1);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
		assertThat(response.getBody().status()).isEqualTo("PENDING");
		assertThat(response.getBody().checks()).isEmpty();

		// Clip nằm trên đĩa để analyzer đọc; chưa xoá vì chưa chấm.
		var stored = clips.findByRequestId(response.getBody().id());
		assertThat(stored).hasSize(1);
		assertThat(Files.exists(CLIP_ROOT.resolve(stored.get(0).getStorageKey()))).isTrue();
	}

	@Test
	void submit_withoutOptIn_rejected() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();
		Exercise squat = exercises.findBySlug("barbell-back-squat").orElseThrow();

		assertThat(submitRaw(headers, squat.getId(), false, 1).getStatusCode())
				.isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void submit_nonAnalyzableExercise_rejected() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		assertThat(submitRaw(headers, nonAnalyzableExercise().getId(), true, 1).getStatusCode())
				.isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void submit_overWeeklyLimit_returns429() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();

		submit(headers, squatId, true, 1);
		submit(headers, squatId, true, 1);

		assertThat(submitRaw(headers, squatId, true, 1).getStatusCode())
				.isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
	}

	@Test
	void submit_withoutExercise_returns400() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		var response = rest.exchange("/api/v1/reviews?optIn=true&viewpoints=SAGITTAL",
				HttpMethod.POST, multipart(headers, List.of("sagittal.json")), String.class);

		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void get_otherUsersReview_returns404() {
		HttpHeaders owner = newAuthedUser(Role.USER).headers();
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID reviewId = submit(owner, squatId, true, 1).getBody().id();

		HttpHeaders stranger = newAuthedUser(Role.USER).headers();
		var resp = rest.exchange("/api/v1/reviews/" + reviewId, HttpMethod.GET,
				new HttpEntity<>(stranger), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void get_llmResult_returnsNamesWithFaultsFirst() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID reviewId = submit(headers, squatId, true, 1).getBody().id();
		finishWithLlmResult(reviewId);

		var review = rest.exchange("/api/v1/reviews/" + reviewId, HttpMethod.GET,
				new HttpEntity<>(headers), ReviewResponse.class).getBody();

		assertThat(review.checks()).extracting(ReviewResponse.CheckResultResponse::name)
				.containsExactly("Độ sâu", "Thân thẳng");
		assertThat(review.checks().get(0).code()).isNull();
		assertThat(review.checks().get(0).isPrimary()).isTrue();
	}

	@Test
	void list_returnsOnlyOwnRequests() {
		HttpHeaders owner = newAuthedUser(Role.USER).headers();
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		submit(owner, squatId, true, 1);

		HttpHeaders stranger = newAuthedUser(Role.USER).headers();
		var mine = rest.exchange("/api/v1/reviews", HttpMethod.GET,
				new HttpEntity<>(stranger), ReviewResponse[].class);

		assertThat(List.of(mine.getBody())).isEmpty();
	}

	@Test
	void list_returnsNewest20_eachWithOwnChecksAndViewpoints() {
		AuthedUser user = newAuthedUser(Role.USER);
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		// Lần thứ i gửi cách đây i phút: lần 1 mới nhất, lần 21 cũ nhất và bị cắt.
		List<UUID> ids = IntStream.rangeClosed(1, 21).mapToObj(i -> seedDoneReview(user.userId(), squatId, i)).toList();
		String code = jdbc.queryForObject("SELECT code FROM form_checks WHERE id = ?", String.class, someFormCheck(squatId));

		List<ReviewResponse> body = List.of(rest.exchange("/api/v1/reviews", HttpMethod.GET,
				new HttpEntity<>(user.headers()), ReviewResponse[].class).getBody());

		assertThat(body).extracting(ReviewResponse::id).containsExactlyElementsOf(ids.subList(0, 20));
		for (int i = 0; i < 20; i++) {
			ReviewResponse review = body.get(i);
			// Nạp theo lô mà vẫn đúng lần nào của lần đó: mục, mã mục kiểm và góc quay không lẫn sang lần khác.
			assertThat(review.checks()).extracting(ReviewResponse.CheckResultResponse::name)
					.containsExactlyInAnyOrder("Mục " + (i + 1), null);
			assertThat(review.checks()).extracting(ReviewResponse.CheckResultResponse::code)
					.containsExactlyInAnyOrder(null, code);
			assertThat(review.viewpoints()).containsExactly("góc " + (i + 1));
		}
	}

	@Test
	void list_queryCountDoesNotGrowWithReviewCount() {
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID oneReview = newAuthedUser(Role.USER).userId();
		seedDoneReview(oneReview, squatId, 1);
		UUID manyReviews = newAuthedUser(Role.USER).userId();
		IntStream.rangeClosed(1, 10).forEach(i -> seedDoneReview(manyReviews, squatId, i));

		assertThat(statementsToList(manyReviews)).isEqualTo(statementsToList(oneReview));
	}

	/** Số câu SQL Hibernate chạy cho một lần GET danh sách, gọi thẳng service để không lẫn query xác thực. */
	private long statementsToList(UUID userId) {
		Statistics stats = emf.unwrap(SessionFactory.class).getStatistics();
		stats.setStatisticsEnabled(true);
		stats.clear();
		try {
			reviewService.list(userId);
			return stats.getPrepareStatementCount();
		} finally {
			stats.setStatisticsEnabled(false);
		}
	}

	// ── Chấm form trong trợ lý (design-cham-form-chat-v1 §5.4) ──

	@Test
	void taoVoiThreadCuaNguoiKhac_404() {
		AuthedUser owner = newAuthedUser(Role.USER);
		HttpHeaders other = newAuthedUser(Role.USER).headers();
		UUID thread = thread(owner.userId());

		var resp = rest.exchange(url(squatId(), true) + "&threadId=" + thread, HttpMethod.POST, multipart(other, 1),
				String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void taoVoiThreadCuaMinh_ganThread() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID thread = thread(me.userId());

		var body = rest.exchange(url(squatId(), true) + "&threadId=" + thread, HttpMethod.POST,
				multipart(me.headers(), 1), ReviewResponse.class).getBody();

		assertThat(body.threadId()).isEqualTo(thread);
	}

	// ── Gửi video ở ô nhập (design-nhan-bai-video-v1 §5) ──

	@Test
	void guiKhongKemBai_taoLanNhanBai_vaTinVideosKemChu() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID thread = thread(me.userId());

		// Chữ gõ kèm đi trong thân multipart như web/mobile gửi, không trên URL.
		var form = multipart(me.headers(), 2);
		form.getBody().add("note", "nhận xét giúp tôi");
		var body = rest.exchange("/api/v1/reviews?optIn=true&threadId=" + thread, HttpMethod.POST, form,
				ReviewResponse.class).getBody();

		assertThat(body.kind()).isEqualTo("DETECT");
		assertThat(body.exerciseId()).isNull();
		var msg = jdbc.queryForMap("SELECT role, content, cards::text AS cards FROM assistant_messages WHERE thread_id = ?",
				thread);
		assertThat(msg.get("role")).isEqualTo("USER");
		assertThat(msg.get("content")).isEqualTo("nhận xét giúp tôi");
		assertThat((String) msg.get("cards")).contains("\"kind\": \"VIDEOS\"").contains("\"count\": 2");
	}

	@Test
	void guiKhongKemBai_threadMoi_taoThreadTieuDeTuChu() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID thread = UUID.randomUUID();

		var resp = rest.exchange("/api/v1/reviews?optIn=true&threadId=" + thread, HttpMethod.POST,
				multipart(me.headers(), 1), ReviewResponse.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
		assertThat(jdbc.queryForObject("SELECT title FROM assistant_threads WHERE id = ? AND user_id = ?", String.class,
				thread, me.userId())).isEqualTo("Gửi video chấm form");
	}

	@Test
	void nhanBai_khongTruLuotChamTuan() {
		// Người dùng 12-01: lần nhận bài không trừ vào lượt chấm, có giới hạn riêng.
		AuthedUser me = newAuthedUser(Role.USER);
		submit(me.headers(), squatId(), true, 1);
		submit(me.headers(), squatId(), true, 1);

		var detect = rest.exchange("/api/v1/reviews?optIn=true&threadId=" + thread(me.userId()), HttpMethod.POST,
				multipart(me.headers(), 1), String.class);

		assertThat(detect.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
	}

	@Test
	void nhanBai_quaGioiHanRieng_429_lanChamVanDuoc() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID thread = thread(me.userId());
		for (int i = 0; i < 3; i++) {
			assertThat(rest.exchange("/api/v1/reviews?optIn=true&threadId=" + thread, HttpMethod.POST,
					multipart(me.headers(), 1), String.class).getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
		}

		var fourth = rest.exchange("/api/v1/reviews?optIn=true&threadId=" + thread, HttpMethod.POST,
				multipart(me.headers(), 1), String.class);

		assertThat(fourth.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
		assertThat(fourth.getBody()).contains("gõ tên bài");
		submit(me.headers(), squatId(), true, 1);
	}

	@Test
	void guiKhongKemBai_kemLanChamTruoc_400() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID parent = seedDoneReview(me.userId(), squatId(), 1);

		var resp = rest.exchange("/api/v1/reviews?optIn=true&threadId=" + thread(me.userId()) + "&parentRequestId="
				+ parent, HttpMethod.POST, multipart(me.headers(), 1), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void guiCoBai_coThread_tinVideosKhongChu() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID thread = thread(me.userId());

		var body = rest.exchange(url(squatId(), true) + "&threadId=" + thread, HttpMethod.POST,
				multipart(me.headers(), 1), ReviewResponse.class).getBody();

		assertThat(body.kind()).isEqualTo("GRADE");
		assertThat(jdbc.queryForObject("SELECT content FROM assistant_messages WHERE thread_id = ? AND role = 'USER'",
				String.class, thread)).isEmpty();
	}

	@Test
	void guiKhongKemBai_threadNguoiKhac_404() {
		UUID thread = thread(newAuthedUser(Role.USER).userId());

		var resp = rest.exchange("/api/v1/reviews?optIn=true&threadId=" + thread, HttpMethod.POST,
				multipart(newAuthedUser(Role.USER).headers(), 1), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void guiThem_parentNguoiKhac_404() {
		UUID parent = seedDoneReview(newAuthedUser(Role.USER).userId(), squatId(), 1);
		HttpHeaders me = newAuthedUser(Role.USER).headers();

		var resp = rest.exchange(url(squatId(), true) + "&parentRequestId=" + parent, HttpMethod.POST,
				multipart(me, 1), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void guiThem_parentKhacBai_400() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID pushUp = exercises.findBySlug("push-up").orElseThrow().getId();
		UUID parent = seedDoneReview(me.userId(), pushUp, 1);

		var resp = rest.exchange(url(squatId(), true) + "&parentRequestId=" + parent, HttpMethod.POST,
				multipart(me.headers(), 1), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void guiThem_parentChuaXong_400() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID pending = submit(me.headers(), squatId(), true, 1).getBody().id();

		var resp = rest.exchange(url(squatId(), true) + "&parentRequestId=" + pending, HttpMethod.POST,
				multipart(me.headers(), 1), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void guiThem_tinhMotLuotTuan() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID parent = seedDoneReview(me.userId(), squatId(), 1);

		var second = rest.exchange(url(squatId(), true) + "&parentRequestId=" + parent, HttpMethod.POST,
				multipart(me.headers(), 1), ReviewResponse.class);
		var third = submitRaw(me.headers(), squatId(), true, 1);

		assertThat(second.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
		assertThat(second.getBody().parentRequestId()).isEqualTo(parent);
		assertThat(third.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);   // giới hạn 2/tuần ở lớp test
	}

	@Test
	void response_coLyDoTungClip_vaGocCan() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID id = seedDoneReview(me.userId(), squatId(), 1);
		jdbc.update("UPDATE video_review_requests SET features = ?::jsonb WHERE id = ?", """
				{"views": [{"clip": 1, "view": "SAGITTAL", "valid": true, "reps": []},
				           {"clip": 2, "view": "UNKNOWN", "valid": false, "reason": "OUT_OF_FRAME",
				            "message": "Chưa thấy đủ người trong khung.", "evidence": {"in_frame_ratio": 0.4}}]}""", id);

		var review = rest.exchange("/api/v1/reviews/" + id, HttpMethod.GET, new HttpEntity<>(me.headers()),
				ReviewResponse.class).getBody();

		assertThat(review.clips()).extracting(ReviewResponse.ClipResultResponse::valid).containsExactly(true, false);
		assertThat(review.clips().get(1).reason()).isEqualTo("OUT_OF_FRAME");
		assertThat(review.clips().get(1).message()).isEqualTo("Chưa thấy đủ người trong khung.");
		assertThat(review.neededViews()).containsExactlyInAnyOrder("SAGITTAL", "FRONTAL");
	}

	@Test
	void adminLuuNhomDongTac_docLaiDung() {
		HttpHeaders admin = newAuthedUser(Role.ADMIN).headers();
		Exercise ex = nonAnalyzableExercise();
		String path = "/api/v1/exercises/" + ex.getId() + "/form-checks/movement-family";

		var put = rest.exchange(path, HttpMethod.PUT, json(admin, "{\"movementFamily\": \"LUNGE\"}"), String.class);
		var get = rest.exchange(path, HttpMethod.GET, new HttpEntity<>(admin), String.class);
		var clear = rest.exchange(path, HttpMethod.PUT, json(admin, "{\"movementFamily\": null}"), String.class);

		assertThat(put.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(get.getBody()).contains("\"movementFamily\":\"LUNGE\"");
		assertThat(clear.getBody()).contains("\"movementFamily\":null");
	}

	@Test
	void adminNhomDongTacLa_400_nguoiTap_403() {
		Exercise ex = nonAnalyzableExercise();
		String path = "/api/v1/exercises/" + ex.getId() + "/form-checks/movement-family";

		var bad = rest.exchange(path, HttpMethod.PUT, json(newAuthedUser(Role.ADMIN).headers(),
				"{\"movementFamily\": \"DEADLIFT\"}"), String.class);
		var user = rest.exchange(path, HttpMethod.PUT, json(newAuthedUser(Role.USER).headers(),
				"{\"movementFamily\": \"SQUAT\"}"), String.class);

		assertThat(bad.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
		assertThat(user.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
	}

	private UUID squatId() {
		return exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
	}

	private UUID thread(UUID userId) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO assistant_threads (id, user_id, title) VALUES (?, ?, 't')", id, userId);
		return id;
	}

	private HttpEntity<String> json(HttpHeaders headers, String body) {
		HttpHeaders merged = new HttpHeaders();
		merged.addAll(headers);
		merged.setContentType(MediaType.APPLICATION_JSON);
		return new HttpEntity<>(body, merged);
	}

	/** Một lần chấm xong, gửi cách đây `minutesAgo` phút: một mục LLM, một mục rule cũ gắn form_check, một clip. */
	private UUID seedDoneReview(UUID userId, UUID exerciseId, int minutesAgo) {
		UUID id = jdbc.queryForObject("INSERT INTO video_review_requests (user_id, exercise_id, status, created_at, "
				+ "finished_at) VALUES (?, ?, 'DONE', now() - ? * interval '1 minute', now()) RETURNING id",
				UUID.class, userId, exerciseId, minutesAgo);
		jdbc.update("INSERT INTO review_results (request_id, name_vi, verdict, is_primary) VALUES (?, ?, 'PASS', true)",
				id, "Mục " + minutesAgo);
		jdbc.update("INSERT INTO review_results (request_id, form_check_id, verdict) VALUES (?, ?, 'WARN')",
				id, someFormCheck(exerciseId));
		jdbc.update("INSERT INTO video_clips (request_id, storage_key, viewpoint, deleted_at) VALUES (?, ?, ?, now())",
				id, "test/" + id, "góc " + minutesAgo);
		return id;
	}

	private UUID someFormCheck(UUID exerciseId) {
		return jdbc.queryForObject("SELECT id FROM form_checks WHERE exercise_id = ? ORDER BY id LIMIT 1",
				UUID.class, exerciseId);
	}

	/** Giả lập analyzer chấm xong bằng LLM: có features, hai mục không gắn form_check. */
	private void finishWithLlmResult(UUID reviewId) {
		jdbc.update("UPDATE video_review_requests SET status = 'DONE', finished_at = now(), "
				+ "features = '{\"views\": []}'::jsonb WHERE id = ?", reviewId);
		jdbc.update("INSERT INTO review_results (request_id, name_vi, verdict, measured, cue_text_vi, is_primary) "
				+ "VALUES (?, 'Thân thẳng', 'PASS', '{\"evidence\": []}'::jsonb, 'Giữ thân thẳng.', false), "
				+ "(?, 'Độ sâu', 'FAIL', '{\"evidence\": []}'::jsonb, 'Hạ hông thấp hơn.', true)",
				reviewId, reviewId);
	}

	/** Bài mới chưa có khớp cần kiểm nên chưa chấm được. */
	private Exercise nonAnalyzableExercise() {
		return exercises.save(new Exercise("test-" + UUID.randomUUID(), "Test", null,
				new String[0], new String[0], null, null, false));
	}

	private ResponseEntity<ReviewResponse> submit(HttpHeaders headers, UUID exerciseId, boolean optIn, int clipCount) {
		var response = rest.exchange(
				url(exerciseId, optIn), HttpMethod.POST, multipart(headers, clipCount), ReviewResponse.class);
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
		return response;
	}

	private ResponseEntity<String> submitRaw(HttpHeaders headers, UUID exerciseId, boolean optIn, int clipCount) {
		return rest.exchange(url(exerciseId, optIn), HttpMethod.POST, multipart(headers, clipCount), String.class);
	}

	private String url(UUID exerciseId, boolean optIn) {
		return "/api/v1/reviews?exerciseId=" + exerciseId + "&optIn=" + optIn;
	}

	private HttpEntity<MultiValueMap<String, Object>> multipart(HttpHeaders headers, int clipCount) {
		return multipart(headers, IntStream.range(0, clipCount).mapToObj(i -> "clip" + i + ".mp4").toList());
	}

	private HttpEntity<MultiValueMap<String, Object>> multipart(HttpHeaders headers, List<String> filenames) {
		MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
		filenames.forEach(name -> body.add("clips", namedResource(name)));
		HttpHeaders merged = new HttpHeaders();
		merged.addAll(headers);
		merged.setContentType(MediaType.MULTIPART_FORM_DATA);
		return new HttpEntity<>(body, merged);
	}

	/** Nội dung clip không quan trọng ở tầng này — analyzer mới là chỗ giải mã. */
	private ByteArrayResource namedResource(String filename) {
		return new ByteArrayResource("fake-clip-bytes".getBytes()) {
			@Override
			public String getFilename() {
				return filename;
			}
		};
	}
}
