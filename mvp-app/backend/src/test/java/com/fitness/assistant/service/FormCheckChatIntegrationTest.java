package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.MessageResponse;
import com.fitness.assistant.dto.ThreadDetailResponse;
import com.fitness.assistant.dto.ThreadSummaryResponse;
import com.fitness.assistant.service.tools.AssistantTools;
import com.fitness.assistant.service.tools.ToolCallLog;
import com.fitness.auth.entity.Role;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.support.PostgresIntegrationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** Chấm form trong trợ lý (design-cham-form-chat-v1 §5.4, §5.5): cuộc trò chuyện, tool, nhận xét sau khi chấm. */
class FormCheckChatIntegrationTest extends PostgresIntegrationTest {

	private static final String BASE = "/api/v1/assistant/threads";

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private ExerciseRepository exercises;
	@Autowired
	private AssistantService assistantService;
	@Autowired
	private AssistantThreadService threadService;
	@Autowired
	private AssistantTools tools;
	@Autowired
	private ToolCallLog toolCallLog;
	@MockitoBean
	private ChatModel chatModel;
	@MockitoBean
	private EmbeddingModel embeddingModel;

	@BeforeEach
	void stubEmbeddings() {
		when(embeddingModel.embed(anyString())).thenReturn(new float[512]);
	}

	@AfterEach
	void clear() {
		toolCallLog.clear();
		SecurityContextHolder.clearContext();
	}

	// ── Cuộc trò chuyện ──

	@Test
	void danhSach_chiCuaMinh_moiNhatTruoc() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID old = thread(me.userId(), "cũ", "now() - interval '1 day'");
		UUID recent = thread(me.userId(), "mới", "now()");
		thread(newAuthedUser(Role.USER).userId(), "của người khác", "now()");

		var list = rest.exchange(BASE, HttpMethod.GET, new HttpEntity<>(me.headers()), ThreadSummaryResponse[].class)
				.getBody();

		assertThat(list).extracting(ThreadSummaryResponse::id).containsExactly(recent, old);
	}

	@Test
	void moThread_coTheBai_dungLaiTuDb_baiDaXoa_theGone() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		message(me.userId(), t, "{\"kind\": \"EXERCISE_GUIDE\", \"slugs\": [\"push-up\"]}");
		message(me.userId(), t, "{\"kind\": \"EXERCISE_GUIDE\", \"slugs\": [\"khong-co-bai-nay\"]}");

		ThreadDetailResponse detail = detail(me.headers(), t);

		assertThat(detail.messages().get(0).card().kind()).isEqualTo(CardResponse.EXERCISE_GUIDE);
		assertThat(detail.messages().get(0).card().exercises().get(0).slug()).isEqualTo("push-up");
		assertThat(detail.messages().get(1).card().kind()).isEqualTo(CardResponse.GONE);
	}

	@Test
	void xoaThread_nguoiKhac_404() {
		UUID t = thread(newAuthedUser(Role.USER).userId(), "t", "now()");

		var resp = rest.exchange(BASE + "/" + t, HttpMethod.DELETE,
				new HttpEntity<>(newAuthedUser(Role.USER).headers()), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void xoaThread_khiDangCham_lanChamVanXong_khongTaoTin() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "PROCESSING", null);

		var deleted = rest.exchange(BASE + "/" + t, HttpMethod.DELETE, new HttpEntity<>(me.headers()), String.class);
		jdbc.update("UPDATE video_review_requests SET status = 'DONE', finished_at = now() WHERE id = ?", review);
		var comment = rest.exchange(BASE + "/" + t + "/reviews/" + review + "/comment", HttpMethod.POST,
				new HttpEntity<>(me.headers()), String.class);

		assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
		assertThat(jdbc.queryForObject("SELECT thread_id FROM video_review_requests WHERE id = ?", UUID.class, review))
				.isNull();
		assertThat(comment.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM assistant_messages WHERE review_request_id = ?",
				Long.class, review)).isZero();
	}

	@Test
	void hoiCauMoi_taoThread_tieuDe60KyTu() {
		UUID me = newAuthedUser(Role.USER).userId();
		stubModelReply("Chào bạn.");
		UUID t = UUID.randomUUID();

		assistantService.ask(me, t, "Mình muốn hỏi về cách sắp xếp lịch tập trong tuần sao cho hợp lý với công việc");

		assertThat(jdbc.queryForObject("SELECT title FROM assistant_threads WHERE id = ?", String.class, t)).hasSize(60);
	}

	@Test
	void pick_bamThe_khongGoiModel() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");

		MessageResponse msg = rest.exchange(BASE + "/" + t + "/pick", HttpMethod.POST,
				new HttpEntity<>(Map.of("exerciseId", squatId()), me.headers()), MessageResponse.class).getBody();

		assertThat(msg.card().kind()).isEqualTo(CardResponse.FORM_CHECK_START);
		assertThat(msg.card().formCheck().neededViews()).containsExactly("FRONTAL", "SAGITTAL");
		verify(chatModel, never()).call(any(Prompt.class));
	}

	// ── Tool ──

	@Test
	void findGradable_chiBaiChamDuoc_motBai_theStart() {
		asUser(newAuthedUser(Role.USER).userId());

		var result = tools.findGradableExercise("Barbell Back Squat");

		assertThat(result.exercises()).containsExactly(exercises.findBySlug("barbell-back-squat").orElseThrow().getNameEn());
		assertThat(toolCallLog.card().kind()).isEqualTo(CardResponse.FORM_CHECK_START);
	}

	/**
	 * Thử thật 11-30: "squat" chỉ ra Barbell Back Squat. Thư viện thật có hàng chục biến thể squat chưa cài cách
	 * chấm, gần tên hơn Bodyweight Squat; lấy 20 bài gần nhất rồi mới lọc thì Bodyweight Squat rơi khỏi danh sách.
	 */
	@Test
	void findGradable_nhieuBienTheChuaChamGanTenHon_vanRaCaHaiBaiSquat() {
		asUser(newAuthedUser(Role.USER).userId());
		try {
			for (int i = 0; i < 25; i++) {
				jdbc.update("INSERT INTO exercises (slug, name_en, is_active, is_draft) VALUES (?, ?, true, false)",
						"fc-squat-fixture-" + i, "Squat " + (char) ('a' + i));
			}

			var result = tools.findGradableExercise("squat");

			assertThat(result.exercises()).containsExactlyInAnyOrder("Bodyweight Squat", "Barbell Back Squat");
			assertThat(toolCallLog.card().kind()).isEqualTo(CardResponse.EXERCISE_PICK);
		} finally {
			jdbc.update("DELETE FROM exercises WHERE slug LIKE 'fc-squat-fixture-%'");
		}
	}

	@Test
	void findGradable_baiChuaCaiCachCham_khongLen() {
		asUser(newAuthedUser(Role.USER).userId());
		String name = exercises.findAll().stream().filter(e -> e.isActive() && !e.isAnalyzable()).findFirst()
				.orElseThrow().getNameEn();

		var result = tools.findGradableExercise(name);

		assertThat(result.exercises()).doesNotContain(name);
	}

	@Test
	void getFormCheckResult_khongTraMucNA_threadKhac_nguoiKhac_rong() {
		UUID me = newAuthedUser(Role.USER).userId();
		UUID t = thread(me, "t", "now()");
		UUID review = review(me, t, "DONE", ONE_VALID_ONE_CUT);
		asUser(me);
		toolCallLog.setThreadId(t);

		var mine = tools.getFormCheckResult(review.toString());
		toolCallLog.setThreadId(thread(me, "khác", "now()"));
		var otherThread = tools.getFormCheckResult(review.toString());
		asUser(newAuthedUser(Role.USER).userId());
		toolCallLog.setThreadId(t);
		var otherUser = tools.getFormCheckResult(review.toString());

		assertThat(mine.checks()).extracting(FormCheckFacts.CheckFact::name).containsExactly("Ngồi đủ sâu");
		assertThat(otherThread.checks()).isEmpty();
		assertThat(otherUser.checks()).isEmpty();
	}

	@Test
	void hoiSaiODau_threadDaCham_choQua_chuaCham_chan() {
		UUID me = newAuthedUser(Role.USER).userId();
		UUID graded = thread(me, "t", "now()");
		review(me, graded, "DONE", ONE_VALID_ONE_CUT);
		UUID plain = thread(me, "t2", "now()");
		stubModelReply("Bạn chưa ngồi đủ sâu, hãy hạ hông thấp hơn.");

		var open = assistantService.ask(me, graded, "Mình squat sai ở đâu?");
		var blocked = assistantService.ask(me, plain, "Mình squat sai ở đâu?");

		assertThat(open.blocked()).isFalse();
		assertThat(blocked.blocked()).isTrue();
	}

	// ── Nhận xét sau khi chấm ──

	@Test
	void comment_haiLan_motTin_motLanGoiModel() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "DONE", ONE_VALID_ONE_CUT);
		stubModelReply("Bạn chưa ngồi đủ sâu. Hạ hông tới khi đùi song song sàn.");

		MessageResponse first = comment(me.headers(), t, review);
		MessageResponse second = comment(me.headers(), t, review);

		assertThat(second.id()).isEqualTo(first.id());
		assertThat(first.card().kind()).isEqualTo(CardResponse.FORM_CHECK_RESULT);
		verify(chatModel, times(1)).call(any(Prompt.class));
	}

	@Test
	void comment_goiDongThoi_chiMotTin() throws Exception {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "DONE", ONE_VALID_ONE_CUT);
		// Model trả chậm như thật: hai request cùng thấy "chưa có tin" trong lúc chờ model (code-reviewer 11-30 #1).
		when(chatModel.call(any(Prompt.class))).thenAnswer(inv -> {
			Thread.sleep(400);
			return new ChatResponse(List.of(new Generation(
					new org.springframework.ai.chat.messages.AssistantMessage("Bạn chưa ngồi đủ sâu."))));
		});
		CountDownLatch go = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			List<Future<MessageResponse>> calls = List.of(
					pool.submit(() -> { go.await(); return comment(me.headers(), t, review); }),
					pool.submit(() -> { go.await(); return comment(me.headers(), t, review); }));
			go.countDown();
			assertThat(calls.get(0).get().id()).isEqualTo(calls.get(1).get().id());
		} finally {
			pool.shutdown();
		}
		assertThat(jdbc.queryForObject("SELECT count(*) FROM assistant_messages WHERE review_request_id = ?",
				Long.class, review)).isEqualTo(1);
		verify(chatModel, times(1)).call(any(Prompt.class));
	}

	@Test
	void lanChamLoi_khongNamMaiTrongDangCho() {
		// FAILED không bao giờ có tin nhận xét: để trong pendingReviews thì thẻ lỗi đứng mãi dưới mọi câu hỏi mới.
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		review(me.userId(), t, "FAILED", null);
		UUID running = review(me.userId(), t, "PROCESSING", null);

		var detail = threadService.detail(me.userId(), t);

		assertThat(detail.pendingReviews()).extracting(r -> r.id()).containsExactly(running);
	}

	@Test
	void comment_motClipLoi_coCauNhacDungLyDo_thieuGoc_cauCuoiHoiGuiThem() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "DONE", ONE_VALID_ONE_CUT);
		stubModelReply("Bạn chưa ngồi đủ sâu. Hạ hông tới khi đùi song song sàn.");

		String text = comment(me.headers(), t, review).text();

		assertThat(text).startsWith("Bạn chưa ngồi đủ sâu.");
		assertThat(text).contains("Video 2 chưa chấm được: Chưa thấy đủ người trong khung.");
		assertThat(text).endsWith("Bài này cần thêm góc chính diện để chấm Gối không chụm. "
				+ "Bạn gửi thêm video góc đó được không?");
	}

	@Test
	void comment_tatCaLoi_khongGoiModel() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "REJECTED", """
				{"views": [{"clip": 1, "view": "UNKNOWN", "valid": false, "reason": "OUT_OF_FRAME",
				            "message": "Chưa thấy đủ người trong khung."}]}""");

		String text = comment(me.headers(), t, review).text();

		assertThat(text).startsWith("Video 1 chưa chấm được");
		verify(chatModel, never()).call(any(Prompt.class));
	}

	@Test
	void comment_nhanXetNhacMucGocThieu_biThay() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "DONE", ONE_VALID_ONE_CUT);
		stubModelReply("Bạn chưa ngồi đủ sâu, còn gối không chụm thì ổn.");

		assertThat(comment(me.headers(), t, review).text()).startsWith(FormCheckCommentService.COMMENT_FALLBACK);
	}

	@Test
	void openAiLoi_vanLuuThe_cauCoDinh() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "DONE", ONE_VALID_ONE_CUT);
		when(chatModel.call(any(Prompt.class))).thenThrow(new org.springframework.ai.retry.TransientAiException("hỏng"));

		MessageResponse msg = comment(me.headers(), t, review);

		assertThat(msg.text()).startsWith(FormCheckCommentService.COMMENT_UNAVAILABLE);
		assertThat(msg.card().kind()).isEqualTo(CardResponse.FORM_CHECK_RESULT);
	}

	@Test
	void lanChamChuaXong_409_threadNguoiKhac_404() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		UUID review = review(me.userId(), t, "PROCESSING", null);

		var pending = rest.exchange(BASE + "/" + t + "/reviews/" + review + "/comment", HttpMethod.POST,
				new HttpEntity<>(me.headers()), String.class);
		var other = rest.exchange(BASE + "/" + t + "/reviews/" + review + "/comment", HttpMethod.POST,
				new HttpEntity<>(newAuthedUser(Role.USER).headers()), String.class);

		assertThat(pending.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(other.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	// ── Nhận bài từ video (design-nhan-bai-video-v1 §4) ──

	@Test
	void nhanBai_nhomNhieuBai_theChonChiBaiCungNhom_khongGoiModel() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");

		MessageResponse msg = comment(me.headers(), t, detect(me.userId(), t, "\"SQUAT\""));

		assertThat(msg.text()).startsWith("Video giống bài squat. Bạn muốn chấm form bài nào?");
		assertThat(msg.card().kind()).isEqualTo(CardResponse.EXERCISE_PICK);
		assertThat(msg.card().picks()).extracting(p -> p.nameEn())
				.containsExactlyInAnyOrder("Bodyweight Squat", "Barbell Back Squat");
		verify(chatModel, never()).call(any(Prompt.class));
	}

	@Test
	void nhanBai_nhomMotBai_hoiXacNhan_theHuongDan() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");

		MessageResponse msg = comment(me.headers(), t, detect(me.userId(), t, "\"PUSHUP\""));

		assertThat(msg.text()).startsWith("Video giống bài Push-up. Bạn muốn chấm form bài này phải không?");
		assertThat(msg.card().kind()).isEqualTo(CardResponse.FORM_CHECK_START);
		assertThat(msg.card().formCheck().nameEn()).isEqualTo("Push-up");
		// Mở lại cuộc trò chuyện vẫn thấy đúng thẻ đó, không phải thẻ kết quả.
		assertThat(detail(me.headers(), t).messages().get(0).card().kind()).isEqualTo(CardResponse.FORM_CHECK_START);
	}

	@Test
	void nhanBai_khongNhanRa_moiGoTenBai_khongThe() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");

		MessageResponse msg = comment(me.headers(), t, detect(me.userId(), t, "null"));

		assertThat(msg.text()).isEqualTo(FormCheckCommentService.DETECT_UNKNOWN);
		assertThat(msg.card()).isNull();
	}

	@Test
	void nhanBai_dangCho_coKindDetect_tinVideosCoThe() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID t = thread(me.userId(), "t", "now()");
		jdbc.update("INSERT INTO assistant_messages (user_id, thread_id, role, content, cards) "
				+ "VALUES (?, ?, 'USER', '', '{\"kind\": \"VIDEOS\", \"count\": 2}'::jsonb)", me.userId(), t);
		jdbc.update("INSERT INTO video_review_requests (user_id, kind, status, thread_id) VALUES (?, 'DETECT', "
				+ "'PENDING', ?)", me.userId(), t);

		ThreadDetailResponse d = detail(me.headers(), t);

		assertThat(d.pendingReviews()).extracting(r -> r.kind()).containsExactly("DETECT");
		assertThat(d.messages().get(0).card().kind()).isEqualTo(CardResponse.VIDEOS);
		assertThat(d.messages().get(0).card().videoCount()).isEqualTo(2);
	}

	@Test
	void nhanBai_xongSauLanCham_khongCheKetQuaCham() {
		// code-reviewer 11-30 #1: lần nhận bài DONE mới hơn không có mục chấm, lấy nó làm "lần chấm mới nhất" thì câu
		// hỏi về squat vừa chấm bị chặn như chưa chấm.
		UUID me = newAuthedUser(Role.USER).userId();
		UUID t = thread(me, "t", "now()");
		review(me, t, "DONE", ONE_VALID_ONE_CUT);
		jdbc.update("INSERT INTO video_review_requests (user_id, kind, status, thread_id, features, finished_at) "
				+ "VALUES (?, 'DETECT', 'DONE', ?, '{\"detected\": {\"family\": null}}'::jsonb, now() + interval '1 minute')",
				me, t);
		stubModelReply("Bạn chưa ngồi đủ sâu, hãy hạ hông thấp hơn.");

		assertThat(assistantService.ask(me, t, "Mình squat sai ở đâu?").blocked()).isFalse();
	}

	private UUID detect(UUID user, UUID thread, String familyJson) {
		return jdbc.queryForObject("INSERT INTO video_review_requests (user_id, kind, status, thread_id, features, "
				+ "finished_at) VALUES (?, 'DETECT', 'DONE', ?, ?::jsonb, now()) RETURNING id", UUID.class, user, thread,
				"{\"detected\": {\"family\": " + familyJson + "}}");
	}

	// ── Dữ liệu ──

	/** Clip 1 góc ngang hợp lệ, clip 2 mất chân; bài cần cả ngang và chính diện. */
	private static final String ONE_VALID_ONE_CUT = """
			{"views": [{"clip": 1, "view": "SAGITTAL", "valid": true, "reps": []},
			           {"clip": 2, "view": "UNKNOWN", "valid": false, "reason": "OUT_OF_FRAME",
			            "message": "Chưa thấy đủ người trong khung."}]}""";

	private UUID squatId() {
		return exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
	}

	private UUID thread(UUID user, String title, String updatedAtSql) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO assistant_threads (id, user_id, title, updated_at) VALUES (?, ?, ?, " + updatedAtSql + ")",
				id, user, title);
		return id;
	}

	private void message(UUID user, UUID thread, String cards) {
		jdbc.update("INSERT INTO assistant_messages (user_id, thread_id, role, content, cards) "
				+ "VALUES (?, ?, 'ASSISTANT', 'đáp', ?::jsonb)", user, thread, cards);
	}

	/** Lần chấm bài squat: DONE thì có 1 mục đạt-thiếu ở góc ngang và 1 mục chưa chấm được ở góc chính diện. */
	private UUID review(UUID user, UUID thread, String status, String features) {
		UUID id = jdbc.queryForObject("INSERT INTO video_review_requests (user_id, exercise_id, status, thread_id, "
				+ "features, finished_at) VALUES (?, ?, ?, ?, ?::jsonb, now()) RETURNING id",
				UUID.class, user, squatId(), status, thread, features);
		if ("DONE".equals(status)) {
			jdbc.update("INSERT INTO review_results (request_id, name_vi, verdict, measured, cue_text_vi, is_primary) "
					+ "VALUES (?, 'Ngồi đủ sâu', 'FAIL', ?::jsonb, 'Hạ hông tới khi đùi song song sàn.', true)", id,
					"{\"view\": \"SAGITTAL\", \"from\": null, \"to\": 100, \"warn\": 15, "
							+ "\"values\": [{\"rep\": 3, \"value\": 118}], \"worst\": {\"rep\": 3, \"value\": 118}}");
			jdbc.update("INSERT INTO review_results (request_id, name_vi, verdict, measured, cue_text_vi, is_primary) "
					+ "VALUES (?, 'Gối không chụm', 'NOT_APPLICABLE', '{}'::jsonb, NULL, false)", id);
		}
		return id;
	}

	private ThreadDetailResponse detail(HttpHeaders headers, UUID thread) {
		return rest.exchange(BASE + "/" + thread, HttpMethod.GET, new HttpEntity<>(headers), ThreadDetailResponse.class)
				.getBody();
	}

	private MessageResponse comment(HttpHeaders headers, UUID thread, UUID review) {
		var resp = rest.exchange(BASE + "/" + thread + "/reviews/" + review + "/comment", HttpMethod.POST,
				new HttpEntity<>(headers), MessageResponse.class);
		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
		return resp.getBody();
	}

	private void stubModelReply(String text) {
		when(chatModel.call(any(Prompt.class))).thenReturn(new ChatResponse(
				List.of(new Generation(new org.springframework.ai.chat.messages.AssistantMessage(text)))));
	}

	private void asUser(UUID userId) {
		Jwt jwt = Jwt.withTokenValue("test").header("alg", "none").subject(userId.toString())
				.claim("sub", userId.toString()).build();
		SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
	}
}
