package com.fitness.feedback.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.entity.AssistantThread;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.repository.AssistantThreadRepository;
import com.fitness.auth.entity.Role;
import com.fitness.feedback.repository.CueFeedbackRepository;
import com.fitness.support.PostgresIntegrationTest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/** Bất biến 3: mọi góp ý do máy sinh ra có nút "cái này sai" — kể cả câu trả lời của trợ lý. */
class FeedbackControllerIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private AssistantMessageRepository messages;
	@Autowired
	private AssistantThreadRepository threads;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private CueFeedbackRepository feedbackRepository;

	@Test
	void wrongAssistantAnswer_isRecordedWithNote() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID answerId = assistantAnswerOf(me.userId());

		var resp = post(me, Map.of("assistantMessageId", answerId, "isWrong", true, "note", "sai số buổi"));

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		assertThat(jdbc.queryForObject(
				"select note from cue_feedback where assistant_message_id = ?", String.class, answerId))
				.isEqualTo("sai số buổi");
	}

	/** Chép câu trả lời lúc bấm để góp ý còn nguyên khi người tập xoá cuộc trò chuyện (design-cham-form-chat-v1 §8). */
	@Test
	void gopY_luuSnapshot() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID answerId = assistantAnswerOf(me.userId());

		post(me, Map.of("assistantMessageId", answerId, "isWrong", true));

		assertThat(jdbc.queryForObject("select answer_snapshot from cue_feedback where assistant_message_id = ?",
				String.class, answerId)).isEqualTo("Tuần này bạn có 3 buổi.");
	}

	@Test
	void otherUsersAnswer_returns404_notRecorded() {
		UUID answerId = assistantAnswerOf(newAuthedUser(Role.USER).userId());

		var resp = post(newAuthedUser(Role.USER), Map.of("assistantMessageId", answerId, "isWrong", true));

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
		assertThat(jdbc.queryForObject(
				"select count(*) from cue_feedback where assistant_message_id = ?", Long.class, answerId)).isZero();
	}

	/**
	 * Trước đây reviewResultId / loadDecisionId của người khác vẫn nhận: B ghi được góp ý lên kết
	 * quả của A (làm bẩn số liệu admin), id không tồn tại thì 500 lộ id nào có thật.
	 */
	@Test
	void otherUsersReviewResultOrLoadDecision_returns404() {
		AuthedUser owner = newAuthedUser(Role.USER);
		UUID requestId = jdbc.queryForObject(
				"insert into video_review_requests (user_id) values (?) returning id", UUID.class, owner.userId());
		UUID resultId = jdbc.queryForObject(
				"insert into review_results (request_id, verdict, name_vi) values (?, 'PASS', 'Độ sâu') returning id",
				UUID.class, requestId);
		AuthedUser other = newAuthedUser(Role.USER);

		assertThat(post(other, Map.of("reviewResultId", resultId, "isWrong", true)).getStatusCode())
				.isEqualTo(HttpStatus.NOT_FOUND);
		assertThat(post(other, Map.of("loadDecisionId", UUID.randomUUID(), "isWrong", true)).getStatusCode())
				.isEqualTo(HttpStatus.NOT_FOUND);
		// Chủ kết quả thì vẫn góp ý được.
		assertThat(post(owner, Map.of("reviewResultId", resultId, "isWrong", true)).getStatusCode())
				.isEqualTo(HttpStatus.CREATED);
	}

	@Test
	void twoSourcesAtOnce_rejected() {
		AuthedUser me = newAuthedUser(Role.USER);
		var resp = post(me, Map.of("assistantMessageId", assistantAnswerOf(me.userId()),
				"loadDecisionId", UUID.randomUUID(), "isWrong", true));

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	/** Mức nên ăn (design-thuc-don-v1 §6): server tự chụp mức hiện tại, không nhận số từ client. */
	@Test
	void baoSaiMucNenAn_luuAnhChup() {
		AuthedUser me = newAuthedUser(Role.USER);
		jdbc.update("INSERT INTO profiles (user_id, goal, sessions_per_week, birth_year, gender) VALUES (?, 'MUSCLE', 4, ?, 'MALE')",
				me.userId(), (short) (LocalDate.now().getYear() - 30));
		jdbc.update("INSERT INTO body_metrics (user_id, height_cm, weight_kg, measured_on) VALUES (?, 175, 70, ?)",
				me.userId(), LocalDate.now());

		var resp = post(me, Map.of("nutritionTarget", true, "isWrong", true, "note", "thấp quá"));

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
		assertThat(jdbc.queryForObject(
				"select (nutrition_target_snapshot ->> 'kcal')::int from cue_feedback where user_id = ?", Integer.class,
				me.userId())).isEqualTo(2810);
		assertThat(feedbackRepository.wrongByDayAndSourceSince(Instant.now().minusSeconds(60), "Asia/Ho_Chi_Minh"))
				.anyMatch(row -> "NUTRITION".equals(row[1]));
	}

	@Test
	void baoSaiMucNenAn_thieuHoSo_404() {
		var resp = post(newAuthedUser(Role.USER), Map.of("nutritionTarget", true, "isWrong", true));

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void mucNenAnKemCauTraLoi_bi400() {
		AuthedUser me = newAuthedUser(Role.USER);
		var resp = post(me, Map.of("nutritionTarget", true, "assistantMessageId", assistantAnswerOf(me.userId()),
				"isWrong", true));

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	private UUID assistantAnswerOf(UUID userId) {
		// Tin trỏ tới assistant_threads (V23): tạo thread trước.
		UUID thread = threads.save(new AssistantThread(UUID.randomUUID(), userId, "hỏi lịch")).getId();
		return messages.save(new AssistantMessage(userId, thread, "ASSISTANT", "Tuần này bạn có 3 buổi.")).getId();
	}

	private org.springframework.http.ResponseEntity<String> post(AuthedUser user, Map<String, Object> body) {
		return rest.exchange("/api/v1/feedback", HttpMethod.POST, new HttpEntity<>(body, user.headers()), String.class);
	}
}
