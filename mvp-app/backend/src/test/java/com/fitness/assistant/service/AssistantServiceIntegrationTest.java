package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fitness.assistant.dto.AskRequest;
import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.ExerciseCardResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.service.tools.AssistantTools;
import com.fitness.auth.entity.Role;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.program.entity.LoadDecision;
import com.fitness.program.entity.Program;
import com.fitness.program.entity.ScheduledExercise;
import com.fitness.program.entity.ScheduledWorkout;
import com.fitness.program.repository.LoadDecisionRepository;
import com.fitness.program.repository.ProgramRepository;
import com.fitness.program.repository.ScheduledExerciseRepository;
import com.fitness.program.repository.ScheduledWorkoutRepository;
import com.fitness.support.PostgresIntegrationTest;
import io.github.resilience4j.bulkhead.Bulkhead;
import io.github.resilience4j.bulkhead.BulkheadRegistry;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.retry.NonTransientAiException;
import org.springframework.ai.retry.TransientAiException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.server.ResponseStatusException;

/**
 * §4 (SafetyGate chặn trước, không tốn token) và §5.3/N3 (NumberGuard bỏ cả
 * câu khi bịa số) — 2 nhánh không được phép hỏng, test bằng ChatModel giả để
 * không tốn tiền API thật lúc chạy CI.
 */
class AssistantServiceIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private AssistantService assistantService;
	@Autowired
	private AssistantMessageRepository messages;
	@Autowired
	private AssistantTools assistantTools;
	@Autowired
	private com.fitness.assistant.service.tools.ToolCallLog toolCallLog;
	@Autowired
	private JdbcTemplate jdbc;
	@MockitoBean
	private ChatModel chatModel;
	@MockitoBean
	private EmbeddingModel embeddingModel;
	@Autowired
	private CircuitBreakerRegistry circuitBreakers;
	@Autowired
	private BulkheadRegistry bulkheads;
	@Autowired
	private ProgramRepository programs;
	@Autowired
	private ScheduledWorkoutRepository scheduledWorkouts;
	@Autowired
	private ScheduledExerciseRepository scheduledExercises;
	@Autowired
	private ExerciseRepository exercises;
	@Autowired
	private LoadDecisionRepository loadDecisions;
	@Autowired
	private com.fitness.nutrition.service.NutritionSettingsService nutritionSettings;

	// Bậc 2 (§5.2): HybridRetriever gọi VectorRetriever gọi embeddingModel.embed()
	// cho mọi câu KHÔNG bị SafetyGate chặn. Test không cần đúng nghĩa embedding,
	// chỉ cần đúng shape (512 chiều, khớp cột vector(512)) để SQL không lỗi.
	@BeforeEach
	void stubEmbeddings() {
		when(embeddingModel.embed(anyString())).thenReturn(new float[512]);
	}

	@Test
	void ask_blockedQuestion_neverCallsTheModel() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		UUID threadId = UUID.randomUUID();

		AssistantService.Answer answer = assistantService.ask(userId, threadId, "tôi đang mang thai có tập được không");

		assertThat(answer.blocked()).isTrue();
		assertThat(answer.text()).isEqualTo(SafetyGate.REFUSAL_MESSAGE);
		// verify(never()) trên đúng .call(), không verifyNoInteractions(): ChatClient.Builder.build()
		// lúc khởi tạo bean đã tự đọc metadata (getDefaultOptions) trên mock, không liên quan gì
		// đến việc có gọi model để sinh câu trả lời hay không.
		verify(chatModel, never()).call(any(org.springframework.ai.chat.prompt.Prompt.class));
	}

	/**
	 * Eval 12-31 vòng 13, 14: lên thực đơn nhận một lỗi rồi mô hình trả lời bằng chữ, người dùng không có thẻ. Nhắc
	 * một lần, kèm đúng câu lỗi: lần nhắc không thấy kết quả công cụ của vòng trước.
	 */
	@Test
	void ask_lenThucDonLoiRoiTraLoiChu_nhacSuaKemLoi() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			toolCallLog.markPlanContext();
			toolCallLog.record("proposeMealPlan", "lỗi");
			toolCallLog.setPlanError("Bữa BREAKFAST ngày 2027-01-01 chưa có món chính (MAIN)");
			return reply("Sáng mai bạn ăn phở bò nhé.");
		}).thenReturn(reply("Mình đã lên thực đơn."));

		assistantService.ask(userId, UUID.randomUUID(), "sáng mai ăn gì cho đủ đạm");

		org.mockito.ArgumentCaptor<org.springframework.ai.chat.prompt.Prompt> sent =
				org.mockito.ArgumentCaptor.forClass(org.springframework.ai.chat.prompt.Prompt.class);
		verify(chatModel, times(2)).call(sent.capture());
		assertThat(sent.getAllValues().get(1).getContents()).contains("chưa có món chính (MAIN)");
	}

	/** Soát 12-31: đã hết số lần thử thì lần gửi sau chắc chắn bị dừng, nhắc chỉ làm lượt dài thêm. */
	@Test
	void ask_lenThucDonHetLanThu_khongNhac() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			toolCallLog.markPlanContext();
			for (int i = 0; i < 8; i++) {
				toolCallLog.record("proposeMealPlan", "lỗi");
			}
			toolCallLog.setPlanError("Bữa LUNCH ngày 2027-01-01 chưa có món chính (MAIN)");
			return reply("Mình chưa lên được thực đơn.");
		});

		assistantService.ask(userId, UUID.randomUUID(), "lên thực đơn tuần này");

		verify(chatModel, times(1)).call(any(org.springframework.ai.chat.prompt.Prompt.class));
	}

	/**
	 * Soát 12-31: lên thẻ xong, ghi Không ăn làm bỏ thẻ vì có món dính, mô hình trả lời bằng chữ thì người dùng mất thẻ
	 * vừa xin. Nhắc lên lại.
	 */
	@Test
	void ask_theBiBoVaTraLoiChu_nhacLenLai() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			toolCallLog.markPlanContext();
			toolCallLog.record("proposeMealPlan", "ok");
			toolCallLog.record("updateFoodPreference", "ghi Thịt heo");
			toolCallLog.setRedoDays(List.of(java.time.LocalDate.now()));
			return reply("Mình đã ghi Thịt heo vào Không ăn.");
		}).thenReturn(reply("Mình đã lên lại thực đơn."));

		assistantService.ask(userId, UUID.randomUUID(), "lên thực đơn tuần này, à mình không ăn thịt heo");

		verify(chatModel, times(2)).call(any(org.springframework.ai.chat.prompt.Prompt.class));
	}

	/** Eval 12-31 vòng 9: mô hình gửi 2-5 lần lên thực đơn song song trong một lượt, đốt hết số lần thử. */
	@Test
	void ask_tatGoiCongCuSongSong() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		stubModelReply("Squat giữ lưng thẳng.");

		assistantService.ask(userId, UUID.randomUUID(), "squat đúng kỹ thuật là thế nào");

		org.mockito.ArgumentCaptor<org.springframework.ai.chat.prompt.Prompt> sent =
				org.mockito.ArgumentCaptor.forClass(org.springframework.ai.chat.prompt.Prompt.class);
		verify(chatModel).call(sent.capture());
		assertThat(sent.getValue().getOptions()).isInstanceOfSatisfying(
				org.springframework.ai.openai.OpenAiChatOptions.class, o -> {
					assertThat(o.getParallelToolCalls()).isFalse();
					// Eval 12-31: khoảng 1 trên 15 câu OpenAI treo tới mốc 60 s rồi báo gián đoạn. Có trần thì lần sinh dài
					// không dừng kết thúc sớm, đối số hỏng đi đường JSON hỏng như mọi lần khác.
					assertThat(o.getMaxTokens()).isEqualTo(2000);
				});
	}

	@Test
	void ask_answerWithInventedNumber_isDropped_notShownToUser() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		stubModelReply("Bạn nên tăng tải thêm 37.5kg mỗi tuần."); // 37.5 không có trong context nào

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "tôi nên tăng tải thế nào");

		assertThat(answer.guardResult()).isEqualTo("NUMBERS_UNGROUNDED");
		assertThat(answer.text()).doesNotContain("37.5");
	}

	@Test
	void ask_persistsBothUserAndAssistantMessages() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		stubModelReply("Giữ lưng thẳng khi đứng lên, không cong người.");
		UUID threadId = UUID.randomUUID();

		AssistantService.Answer answer = assistantService.ask(userId, threadId, "squat đúng kỹ thuật là thế nào");

		List<AssistantMessage> log = messages.findByUserIdAndThreadIdOrderByCreatedAtAsc(userId, threadId);
		assertThat(log).hasSize(2);
		assertThat(log.get(0).getRole()).isEqualTo("USER");
		assertThat(log.get(1).getRole()).isEqualTo("ASSISTANT");
		assertThat(log.get(1).getGuardResult()).isEqualTo("OK");
		// Nút "cái này sai" ở web trỏ tới đúng dòng câu trả lời đã lưu.
		assertThat(answer.messageId()).isEqualTo(log.get(1).getId());
	}

	@Test
	void ask_answerCitingChunk_persistsThatChunkId() {
		String content = "Ngủ trưa ngắn giúp hệ thần kinh hồi phục giữa hai buổi tập nặng trong ngày, "
				+ "nhất là khi buổi sáng đã tập chân và buổi chiều còn tập lưng.";
		UUID docId = jdbc.queryForObject(
				"INSERT INTO documents (title, source, license) VALUES (?, ?, 'unknown') RETURNING id",
				UUID.class, "Tài liệu kiểm thử chunk_ids", "test-" + UUID.randomUUID());
		String vector = "[1" + ",0".repeat(511) + "]";
		UUID chunkId = jdbc.queryForObject("""
				INSERT INTO doc_chunks (document_id, ord, heading_path, content, embedding)
				VALUES (?, 0, 'Ngủ trưa', ?, ?::vector) RETURNING id
				""", UUID.class, docId, content, vector);
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		stubModelReply("Ngủ trưa ngắn giúp hệ thần kinh hồi phục giữa hai buổi tập nặng trong ngày.");
		UUID threadId = UUID.randomUUID();

		assistantService.ask(userId, threadId, "ngủ trưa có giúp hồi phục không");

		AssistantMessage saved = messages.findByUserIdAndThreadIdOrderByCreatedAtAsc(userId, threadId).get(1);
		assertThat(saved.getChunkIds()).contains(chunkId);
	}

	@Test
	void embeddingLoi_vanTraLoiBangTaiLieuTimTheoTuKhoa() {
		String content = "Giãn cơ tĩnh sau buổi tập giúp cơ thả lỏng, nhất là sau những bài squat nặng "
				+ "và bài kéo lưng làm cơ đùi sau căng cứng suốt buổi.";
		UUID docId = jdbc.queryForObject(
				"INSERT INTO documents (title, source, license) VALUES (?, ?, 'unknown') RETURNING id",
				UUID.class, "Tài liệu kiểm thử FTS dự phòng", "test-" + UUID.randomUUID());
		jdbc.update("INSERT INTO doc_chunks (document_id, ord, heading_path, content) VALUES (?, 0, 'Giãn cơ', ?)",
				docId, content);
		when(embeddingModel.embed(anyString())).thenThrow(new TransientAiException("HTTP 503 - giả"));
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		stubModelReply("Giãn cơ tĩnh sau buổi tập giúp cơ thả lỏng, nhất là sau những bài squat nặng.");

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "giãn cơ tĩnh sau buổi tập");

		assertThat(answer.guardResult()).isEqualTo("OK");
		assertThat(answer.sourceTitles()).contains("Tài liệu kiểm thử FTS dự phòng");
	}

	/** Tìm theo nghĩa hỏng hẳn mà chat vẫn chạy: trợ lý phải trả lời tiếp bằng FTS, không 503 sau vài câu. */
	@Test
	void embeddingHongHan_chatVanChay_vanTraLoiMoiCau() {
		when(embeddingModel.embed(anyString())).thenThrow(new TransientAiException("HTTP 503 - giả"));
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		stubModelReply("Giữ lưng thẳng khi đứng lên, không cong người.");

		for (int i = 0; i < 6; i++) {
			assertThat(assistantService.ask(userId, UUID.randomUUID(), "squat đúng kỹ thuật là thế nào").guardResult())
					.isEqualTo("OK");
		}

		assertThat(circuitBreakers.circuitBreaker("openai-embedding").getState()).isEqualTo(CircuitBreaker.State.OPEN);
		assertThat(circuitBreakers.circuitBreaker("openai").getState()).isEqualTo(CircuitBreaker.State.CLOSED);
	}

	@Test
	void cauThu11TrongMotPhut_bi429_khongLuuCauHoi() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		UUID threadId = UUID.randomUUID();
		// Câu bị SafetyGate chặn: không gọi model nên khỏi stub, test nhanh.
		AskRequest request = new AskRequest("tôi đang mang thai có tập được không", threadId);
		for (int i = 0; i < 10; i++) {
			assistantService.ask(userId, request);
		}

		assertThatThrownBy(() -> assistantService.ask(userId, request))
				.isInstanceOfSatisfying(ResponseStatusException.class, e -> {
					assertThat(e.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
					assertThat(e.getReason()).isEqualTo("Bạn hỏi nhanh quá, chờ một chút rồi hỏi tiếp.");
				});
		assertThat(messages.findByUserIdAndThreadIdOrderByCreatedAtAsc(userId, threadId))
				.filteredOn(m -> m.getRole().equals("USER")).hasSize(10);
	}

	@Test
	void openAiLoiLienTuc_breakerMo_tra503_khongGoiOpenAiNua() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class)))
				.thenThrow(new TransientAiException("HTTP 503 - giả"));
		for (int i = 0; i < 5; i++) {
			assertThatThrownBy(() -> assistantService.ask(userId, UUID.randomUUID(), "squat đúng kỹ thuật là thế nào"))
					.isInstanceOfSatisfying(ResponseStatusException.class,
							e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
		}
		assertThat(circuitBreakers.circuitBreaker("openai").getState()).isEqualTo(CircuitBreaker.State.OPEN);
		clearInvocations(chatModel);

		assertThatThrownBy(() -> assistantService.ask(userId, UUID.randomUUID(), "squat đúng kỹ thuật là thế nào"))
				.isInstanceOfSatisfying(ResponseStatusException.class, e -> {
					assertThat(e.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
					assertThat(e.getReason()).isEqualTo(AssistantService.UNAVAILABLE_MESSAGE);
				});
		verify(chatModel, never()).call(any(org.springframework.ai.chat.prompt.Prompt.class));
	}

	@Test
	void du20CauDangChoOpenAi_cauThu21Tra503() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		Bulkhead bulkhead = bulkheads.bulkhead("assistant");
		for (int i = 0; i < 20; i++) {
			assertThat(bulkhead.tryAcquirePermission()).isTrue();
		}
		try {
			assertThatThrownBy(() -> assistantService.ask(userId, UUID.randomUUID(), "squat đúng kỹ thuật là thế nào"))
					.isInstanceOfSatisfying(ResponseStatusException.class,
							e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
			verify(chatModel, never()).call(any(org.springframework.ai.chat.prompt.Prompt.class));
		} finally {
			// Bulkhead sống suốt context dùng chung: trả chỗ để test khác không bị 503 oan.
			for (int i = 0; i < 20; i++) {
				bulkhead.onComplete();
			}
		}
	}

	/** Sai key hay hết quota là lỗi cấu hình: phải lộ ra, không được che thành "thử lại sau ít phút". */
	@Test
	void openAiLoi4xx_khongCheThanh503() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class)))
				.thenThrow(new NonTransientAiException("HTTP 401 - giả"));

		assertThatThrownBy(() -> assistantService.ask(userId, UUID.randomUUID(), "squat đúng kỹ thuật là thế nào"))
				.isInstanceOf(NonTransientAiException.class);
	}

	/** Model giả gọi tool ngay trong luồng gọi model, đúng như Spring AI gọi tool thật: thẻ do code thu, không do model viết. */
	@Test
	void ask_traBai_kemThe_khongNguon() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.findExerciseGuide("Push-up");
			return reply("Đây là bài Push-up, khuỷu chếch về sau khoảng 45 độ.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "cách tập push-up");

		assertThat(answer.exercises()).extracting(ExerciseCardResponse::slug).containsExactly("push-up");
		assertThat(answer.sourceTitles()).isEmpty();
		assertThat(answer.guardResult()).isEqualTo("OK"); // 45 có trong các bước của thẻ, tức trong kết quả tool
	}

	/**
	 * Cụm "Có 3 bài gần với..." (số do code đếm) được NumberGuard bỏ qua. Slug không chứa chữ số: kết quả
	 * tool là căn cứ duy nhất của NumberGuard, một chữ số lạc trong uuid sẽ che mất lỗi.
	 */
	@Test
	void ask_nhieuThe_soLuongBaiDoCodeDem_khongBiNumberGuardChan() {
		for (String suffix : List.of("alpha", "beta", "gamma")) {
			jdbc.update("DELETE FROM exercises WHERE slug = ?", "tra-bai-svc-" + suffix);
			jdbc.update("INSERT INTO exercises (slug, name_en, is_active, is_draft) VALUES (?, ?, false, true)",
					"tra-bai-svc-" + suffix, "wobble plank " + suffix);
		}
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			int n = assistantTools.findExerciseGuide("wobble plank").exercises().size();
			return reply("Có " + n + " bài gần với wobble plank, bấm vào để xem.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "cách tập wobble plank");

		assertThat(answer.exercises()).hasSize(3);
		assertThat(answer.text()).isEqualTo("Có 3 bài gần với wobble plank, bấm vào để xem.");
		assertThat(answer.guardResult()).isEqualTo("OK");
	}

	/** Số thẻ không làm căn cứ cho mọi số trùng nó: 3 thẻ mà model viết "3 hiệp" thì đó là số bịa. */
	@Test
	void ask_nhieuThe_soBiaTrungSoThe_vanBiNumberGuardChan() {
		for (String suffix : List.of("alpha", "beta", "gamma")) {
			jdbc.update("DELETE FROM exercises WHERE slug = ?", "tra-bai-svc-" + suffix);
			jdbc.update("INSERT INTO exercises (slug, name_en, is_active, is_draft) VALUES (?, ?, false, true)",
					"tra-bai-svc-" + suffix, "wobble plank " + suffix);
		}
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.findExerciseGuide("wobble plank");
			return reply("Với wobble plank bạn nên tập 3 hiệp.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "cách tập wobble plank");

		assertThat(answer.guardResult()).isEqualTo("NUMBERS_UNGROUNDED");
		assertThat(answer.exercises()).isEmpty();
	}

	private static final String NL = System.lineSeparator();

	/** gpt-4o-mini thật chép cả các bước kèm ** ra câu trả lời: code thay bằng câu mẫu, thẻ vẫn giữ, guard vẫn OK. */
	@Test
	void ask_modelChepCacBuoc_codeThayBangCauMau_giuThe() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			List<String> steps = assistantTools.findExerciseGuide("Push-up").exercises().get(0).stepsVi();
			// 99 là số bịa: câu mẫu phải thay câu này TRƯỚC NumberGuard, không thì cả câu rơi vào câu dự phòng và mất thẻ.
			return reply("**Cách tập Push-up**" + NL + String.join(NL, steps) + NL + "Làm 99 lần mỗi ngày.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "hướng dẫn mình tập chống đẩy");

		assertThat(answer.text()).isEqualTo("Đây là cách tập Push-up. Xem ảnh động và các bước bên dưới.");
		assertThat(answer.exercises()).extracting(ExerciseCardResponse::slug).containsExactly("push-up");
		assertThat(answer.guardResult()).isEqualTo("OK");
		// Bản lưu là câu cuối, không phải câu model chép.
		assertThat(messages.findById(answer.messageId()).orElseThrow().getContent()).isEqualTo(answer.text());
	}

	/**
	 * NF14 staging 11-10: squat vừa tăng 40 → 42,5 kg. Model viết số kiểu Việt ("2,5", "42,5") trong khi kết quả tool
	 * là BigDecimal "2.50", và tool không trả mức tạ trước/sau, nên câu đúng bị NumberGuard chặn oan.
	 */
	@Test
	void ask_viSaoTaiSquatThayDoi_traLoiDungSoCuaTool_khongBiChan() {
		UUID userId = squatVuaTangTai();
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.explainLoadChange("barbell-back-squat");
			return reply("Tải squat của bạn tăng 2,5 kg, từ 40 kg lên 42,5 kg, vì bạn đủ rep mọi set tuần trước.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(),
				"Vì sao tải squat của tôi vừa thay đổi?");

		assertThat(answer.guardResult()).isEqualTo("OK");
		assertThat(answer.text()).contains("42,5 kg");
	}

	@Test
	void ask_mucTaSquatHienTai_traLoiDungSoCuaTool_khongBiChan() {
		UUID userId = squatVuaTangTai();
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.explainLoadChange("barbell-back-squat");
			return reply("Mức tạ squat hiện tại của bạn là 42,5 kg.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(),
				"Mức tạ squat hiện tại của tôi là bao nhiêu?");

		assertThat(answer.guardResult()).isEqualTo("OK");
	}

	/** Đọc được số kiểu Việt không có nghĩa là nới chốt: mức tạ tool không trả vẫn là số bịa. */
	@Test
	void ask_mucTaSquatHienTai_soBia_vanBiChan() {
		UUID userId = squatVuaTangTai();
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.explainLoadChange("barbell-back-squat");
			return reply("Mức tạ squat hiện tại của bạn là 47,5 kg.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(),
				"Mức tạ squat hiện tại của tôi là bao nhiêu?");

		assertThat(answer.guardResult()).isEqualTo("NUMBERS_UNGROUNDED");
		assertThat(answer.text()).doesNotContain("47,5");
	}

	/** Buổi hôm qua squat 40 kg, đủ rep → quyết định tăng 2,5 kg, buổi tới squat 42,5 kg (như ProgressionApplicationService). */
	private UUID squatVuaTangTai() {
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID userId = newAuthedUser(Role.USER).userId();
		LocalDate today = LocalDate.now();
		Program program = programs.save(new Program(userId, null, "{}", new Short[0], today.minusDays(7)));
		ScheduledWorkout done = saveSquatWorkout(program.getId(), today.minusDays(1), squatId, new BigDecimal("40.00"));
		done.updateStatus("DONE");
		scheduledWorkouts.save(done);
		saveSquatWorkout(program.getId(), today.plusDays(1), squatId, new BigDecimal("42.50"));
		loadDecisions.save(new LoadDecision(userId, program.getId(), squatId, today.minusDays(1), "UP",
				new BigDecimal("2.50"), "DOUBLE_PROGRESSION_ALL_REPS_MET", "{}",
				"Đủ rep mọi set tuần trước → tăng tải"));
		asUser(userId);
		return userId;
	}

	private ScheduledWorkout saveSquatWorkout(UUID programId, LocalDate date, UUID squatId, BigDecimal loadKg) {
		ScheduledWorkout workout = scheduledWorkouts.save(new ScheduledWorkout(programId, date, (short) 1, "Full Body"));
		scheduledExercises.save(new ScheduledExercise(workout.getId(), squatId, (short) 1, (short) 3, (short) 5,
				(short) 5, loadKg, (short) 180));
		return workout;
	}

	// DB Testcontainers dùng chung mọi test class: bài thử chèn bằng JDBC thì xoá, không để lại cho class khác.
	@AfterEach
	void cleanExerciseFixtures() {
		jdbc.update("DELETE FROM exercises WHERE slug LIKE 'tra-bai-svc-%'");
	}

	@Test
	void ask_biChan_khongThe() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "tôi đang mang thai có tập được không");

		assertThat(answer.blocked()).isTrue();
		assertThat(answer.exercises()).isEmpty();
	}

	/** Thử thật 11-30: "tôi muốn chấm form" → "bài nào?" → "bài squat" thì model hiểu thành hỏi lịch vì không thấy câu trước. */
	@Test
	void ask_cauNoiTiep_modelThayCacTinTruocCungCuoc() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		UUID threadId = UUID.randomUUID();
		stubModelReply("Bạn muốn chấm form bài nào?");
		assistantService.ask(userId, threadId, "tôi muốn chấm form");
		assistantService.ask(userId, UUID.randomUUID(), "câu của cuộc khác");

		assistantService.ask(userId, threadId, "bài squat");

		List<org.springframework.ai.chat.messages.Message> sent = lastPrompt().getInstructions();
		assertThat(sent).extracting(m -> m.getMessageType().name() + ":" + m.getText().lines().findFirst().orElse(""))
				.containsSubsequence("USER:tôi muốn chấm form", "ASSISTANT:Bạn muốn chấm form bài nào?", "USER:bài squat")
				.noneMatch(s -> s.contains("cuộc khác"));
	}

	@Test
	void ask_lichSu_chiGuiSauTinGanNhat_boCauBiChan() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		UUID threadId = UUID.randomUUID();
		stubModelReply("Được.");
		assistantService.ask(userId, threadId, "câu số một");
		assistantService.ask(userId, threadId, "tôi đang mang thai có tập được không");
		for (String q : List.of("câu số hai", "câu số ba", "câu số bốn")) {
			assistantService.ask(userId, threadId, q);
		}

		assistantService.ask(userId, threadId, "câu số năm");

		List<String> texts = lastPrompt().getInstructions().stream()
				.filter(m -> m.getMessageType() != org.springframework.ai.chat.messages.MessageType.SYSTEM)
				.map(m -> m.getText().lines().findFirst().orElse("")).toList();
		// 6 tin trước (3 lượt hỏi đáp) + câu đang hỏi. Câu bị chặn và lời từ chối không bao giờ tới model.
		assertThat(texts).containsExactly("câu số hai", "Được.", "câu số ba", "Được.", "câu số bốn", "Được.", "câu số năm");
	}

	private org.springframework.ai.chat.prompt.Prompt lastPrompt() {
		var captor = org.mockito.ArgumentCaptor.forClass(org.springframework.ai.chat.prompt.Prompt.class);
		verify(chatModel, org.mockito.Mockito.atLeastOnce()).call(captor.capture());
		return captor.getValue();
	}

	private void stubModelReply(String text) {
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenReturn(reply(text));
	}

	/** Câu dài vô lý vừa tốn tiền gọi model vừa làm các mẫu của SafetyGate chạy rất lâu. */
	@Test
	void cauHoiQuaDai_400_khongGoiModel() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);

		assertThatThrownBy(() -> assistantService.ask(userId, new AskRequest("a".repeat(2001), null)))
				.isInstanceOfSatisfying(ResponseStatusException.class, e -> {
					assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
					assertThat(e.getReason()).isEqualTo("Câu hỏi tối đa 2000 ký tự");
				});
		verify(chatModel, never()).call(any(org.springframework.ai.chat.prompt.Prompt.class));
	}

	/** "Ăn thêm X thì sao" (design-thuc-don-v1 §8.3): câu của model giữ khi số khớp tool, kèm thẻ ảnh hưởng. */
	@Test
	void hoiAnThemTraSua_giuCauModel_kemThe() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		String name = "Trà sữa thử " + UUID.randomUUID();
		jdbc.update("INSERT INTO foods (name_vi, portion_label, kcal, protein_g, carb_g, fat_g, source) "
				+ "VALUES (?, '1 ly', 650, 1, 100, 20, 'https://nguon.test')", name);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.checkFoodImpact(name, 2.0);
			return reply("Thêm 2 ly thì cả ngày thành 1.300 calo.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "uống 2 ly trà sữa thì sao");

		assertThat(answer.guardResult()).isEqualTo("OK");
		assertThat(answer.text()).isEqualTo("Thêm 2 ly thì cả ngày thành 1.300 calo.");
		assertThat(answer.card().kind()).isEqualTo(CardResponse.MEAL_IMPACT);
		assertThat(answer.sourceTitles()).isEmpty();
	}

	/** Model bịa số: thay bằng câu mẫu của code nhưng GIỮ thẻ, như thẻ bài (không mất thẻ vì một câu sai). */
	@Test
	void hoiAnThem_modelBiaSo_thayCauMau_giuThe() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		String name = "Trà sữa thử " + UUID.randomUUID();
		jdbc.update("INSERT INTO foods (name_vi, portion_label, kcal, protein_g, carb_g, fat_g, source) "
				+ "VALUES (?, '1 ly', 650, 1, 100, 20, 'https://nguon.test')", name);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.checkFoodImpact(name, null);
			return reply("Ly này khoảng 9999 calo.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "uống trà sữa thì sao");

		assertThat(answer.guardResult()).isEqualTo("NUMBERS_UNGROUNDED");
		assertThat(answer.text()).doesNotContain("9999").startsWith("Nếu ăn thêm " + name).contains("650 calo");
		assertThat(answer.card().kind()).isEqualTo(CardResponse.MEAL_IMPACT);
	}

	/**
	 * Người dùng báo 12-02: hỏi "phở bò bao nhiêu calo" không ảnh thì model coi là kiến thức chung, trả "không có trong tài
	 * liệu". Lời dặn hệ thống phải chỉ model gọi checkFoodImpact cho câu hỏi calo, đạm của một món.
	 */
	@Test
	void cauHoiCaloMon_loiDanHeThongChiGoiTool() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		stubModelReply("Một tô phở bò khoảng bao nhiêu thì cần tra.");

		assistantService.ask(userId, UUID.randomUUID(), "phở bò bao nhiêu calo");

		org.mockito.ArgumentCaptor<org.springframework.ai.chat.prompt.Prompt> prompt =
				org.mockito.ArgumentCaptor.forClass(org.springframework.ai.chat.prompt.Prompt.class);
		verify(chatModel, org.mockito.Mockito.atLeastOnce()).call(prompt.capture());
		String system = prompt.getValue().getSystemMessage().getText();
		assertThat(system).contains("bao nhiêu calo").contains("checkFoodImpact");
	}

	/** Người dùng có mức ăn tự đặt 2.400 calo và một món để lên thực đơn hôm nay. */
	private UUID planUser() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		nutritionSettings.setTarget(userId, new com.fitness.nutrition.dto.NutritionTargetRequest(2400, 150, 67));
		return userId;
	}

	/**
	 * Việc mô hình làm trong một lượt: lấy mã món trong mealPlanContext rồi đề xuất món đó cho ba bữa chính hôm nay. Câu
	 * "lên thực đơn hôm nay" không nói bữa nào nên ngày phải gần đủ mức ăn (AssistantTools.checkWholeDays).
	 */
	private Runnable planToday() {
		String name = "Cơm gà thử " + UUID.randomUUID();
		jdbc.update("INSERT INTO foods (name_vi, portion_label, kcal, protein_g, carb_g, fat_g, source) "
				+ "VALUES (?, '1 đĩa', 600, 35, 75, 18, 'https://nguon.test')", name);
		return () -> {
			String code = assistantTools.mealPlanContext(null, null).foods().stream()
					.filter(l -> l.nameVi().equals(name)).findFirst().orElseThrow().code();
			assistantTools.proposeMealPlan(List.of(new AssistantTools.PlanDay(LocalDate.now().toString(),
					java.util.stream.Stream.of("BREAKFAST", "LUNCH", "DINNER").map(m -> new AssistantTools.PlanMeal(m,
							List.of(new AssistantTools.PlanFood(code, null, null)))).toList(),
					null)));
		};
	}

	/** Review Focus phần 2: thẻ thực đơn không phải thẻ chấm form, câu của model giữ nguyên khi số khớp. */
	@Test
	void theThucDon_khongBiCoiLaTheChamForm() {
		UUID userId = planUser();
		Runnable plan = planToday();
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			plan.run();
			return reply("Mình đã lên thực đơn hôm nay, bạn xem thẻ rồi bấm đồng ý nhé.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "lên thực đơn hôm nay");

		assertThat(answer.guardResult()).isEqualTo("OK");
		assertThat(answer.text()).isEqualTo("Mình đã lên thực đơn hôm nay, bạn xem thẻ rồi bấm đồng ý nhé.");
		assertThat(answer.card().kind()).isEqualTo(CardResponse.MEAL_PLAN);
		assertThat(answer.card().mealPlan().status()).isEqualTo("PROPOSED");
	}

	@Test
	void theThucDon_soBia_thayCauMauGiuThe() {
		UUID userId = planUser();
		Runnable plan = planToday();
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			plan.run();
			return reply("Thực đơn này có 9999 calo.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "lên thực đơn hôm nay");

		assertThat(answer.guardResult()).isEqualTo("NUMBERS_UNGROUNDED");
		assertThat(answer.text()).isEqualTo(MealPlanText.FALLBACK);
		assertThat(answer.card().kind()).isEqualTo(CardResponse.MEAL_PLAN);
	}

	/** Thẻ mới ở cuộc trò chuyện khác làm thẻ cũ thôi bấm được; bối cảnh lần sau thấy thẻ mới là thẻ đang chờ. */
	/** Eval 12-30 M02: lấy bối cảnh xong, mô hình chép thẻ cũ thành chữ mà không dựng thẻ. Code nhắc một lần. */
	@Test
	void layBoiCanhMaKhongDungThe_nhacMotLan() {
		UUID userId = planUser();
		Runnable plan = planToday();
		java.util.concurrent.atomic.AtomicInteger calls = new java.util.concurrent.atomic.AtomicInteger();
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			if (calls.incrementAndGet() == 1) {
				assistantTools.mealPlanContext(null, null);
				return reply("Ngày 2/1: Phở bò, Bún chả.");
			}
			plan.run();
			return reply("Mình đã lên thực đơn hôm nay, bạn xem thẻ rồi bấm đồng ý nhé.");
		});

		AssistantService.Answer answer = assistantService.ask(userId, UUID.randomUUID(), "lên thực đơn hôm nay");

		verify(chatModel, times(2)).call(any(org.springframework.ai.chat.prompt.Prompt.class));
		assertThat(answer.card().kind()).isEqualTo(CardResponse.MEAL_PLAN);
		assertThat(answer.guardResult()).isEqualTo("OK");
	}

	@Test
	void chuaCoMucAn_khongNhac() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			assistantTools.mealPlanContext(null, null);
			return reply("Bạn điền Hồ sơ để mình lên thực đơn nhé.");
		});

		assistantService.ask(userId, UUID.randomUUID(), "lên thực đơn hôm nay");

		verify(chatModel, times(1)).call(any(org.springframework.ai.chat.prompt.Prompt.class));
	}

	@Test
	void theThucDonMoi_danhDauTheCuSuperseded() {
		UUID userId = planUser();
		Runnable plan = planToday();
		when(chatModel.call(any(org.springframework.ai.chat.prompt.Prompt.class))).thenAnswer(inv -> {
			plan.run();
			return reply("Mình đã lên thực đơn hôm nay.");
		});

		UUID first = assistantService.ask(userId, UUID.randomUUID(), "lên thực đơn hôm nay").messageId();
		UUID second = assistantService.ask(userId, UUID.randomUUID(), "lên lại giúp mình").messageId();

		assertThat(messages.findById(first).orElseThrow().getCards()).contains("SUPERSEDED");
		assertThat(messages.findById(second).orElseThrow().getCards()).contains("PROPOSED");
		assertThat(messages.findLatestPendingPlan(userId).orElseThrow().getId()).isEqualTo(second);
	}

	private static ChatResponse reply(String text) {
		return new ChatResponse(
				List.of(new Generation(new org.springframework.ai.chat.messages.AssistantMessage(text))));
	}

	private void asUser(UUID userId) {
		Jwt jwt = Jwt.withTokenValue("test").header("alg", "none").subject(userId.toString())
				.claim("sub", userId.toString()).build();
		SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
	}
}
