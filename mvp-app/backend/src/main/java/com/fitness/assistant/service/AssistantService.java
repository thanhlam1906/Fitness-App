package com.fitness.assistant.service;

import com.fitness.assistant.dto.AskRequest;
import com.fitness.assistant.dto.AskResponse;
import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.ExerciseCardResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.entity.AssistantThread;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.repository.AssistantThreadRepository;
import com.fitness.assistant.service.retrieval.FtsRetriever;
import com.fitness.assistant.service.retrieval.HybridRetriever;
import com.fitness.assistant.service.tools.AssistantTools;
import com.fitness.assistant.service.tools.ToolCallLog;
import com.fitness.common.RateLimits;
import com.fitness.review.repository.VideoReviewRequestRepository;
import com.fitness.review.service.ReviewService;
import io.github.resilience4j.bulkhead.Bulkhead;
import io.github.resilience4j.bulkhead.BulkheadFullException;
import io.github.resilience4j.bulkhead.BulkheadRegistry;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.retry.TransientAiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

/**
 * Điều phối trợ lý — concept-chatbot-v1.md §4:
 * SafetyGate (nhóm D) → LLM + tool calling (nhóm B/C) + chunk hybrid FTS+vector
 * (nhóm A, §5.2) → sinh câu trả lời → NumberGuard → lưu assistant_messages.
 *
 * Không SSE ở Vòng 0: NumberGuard cần câu trả lời ĐẦY ĐỦ mới quyết được giữ
 * hay bỏ (§5.3, cùng triết lý "không tin thì bỏ cả câu" của
 * analyzer/advisor.py) — stream token thì phần đầu đã hiện ra trước khi guard
 * kịp chạy, vô hiệu hoá chính guard đó. Trả một lần, đơn giản hơn và đúng.
 */
@Service
public class AssistantService {

	// System prompt cố định đặt đầu — §10 lớp 2, gia cố cho SafetyGate (lớp 1),
	// không thay được lớp 1.
	private static final String SYSTEM_PROMPT = """
			Bạn là trợ lý tập luyện trong app, trả lời tiếng Việt, ngắn gọn, đi thẳng vào ý.

			Quy tắc bắt buộc, không được vi phạm:
			- Không chẩn đoán chấn thương/bệnh, không tư vấn liều thuốc hay thực phẩm chức năng,
			  không tư vấn cho thai kỳ hay bệnh nền: hướng người dùng tới chuyên gia y tế.
			- Không đánh giá form/kỹ thuật qua mô tả bằng chữ. Người dùng muốn chấm form một bài: gọi
			  findGradableExercise với tên bài. Không nói tên bài thì hỏi lại muốn chấm bài nào, không đoán.
			  Câu có tên bài mà không rõ muốn chấm form hay hỏi cách tập thì hỏi lại.
			- Chỉ nói về form dựa trên "Kết quả chấm form" do hệ thống đưa vào hoặc tool getFormCheckResult trả.
			  Không nói về mục không có trong kết quả, góc quay chưa gửi hay video chưa chấm được.
			- Người dùng hỏi MỘT món ăn, đồ uống bao nhiêu calo, đạm, tinh bột, béo (vd "phở bò bao nhiêu calo"), hay ăn
			  thêm món đó thì sao: PHẢI gọi checkFoodImpact với tên món, KHÔNG tự nói số, KHÔNG coi là câu hỏi kiến thức
			  chung. Tool không có món thì nói món chưa có trong danh sách.
			- Người dùng nhờ lên hay đổi thực đơn ("lên thực đơn tuần này", "ngày mai ăn gì cho đủ đạm", "bỏ trà sữa
			  đi"), hay nói một ý về thẻ thực đơn vừa đề xuất: PHẢI gọi mealPlanContext rồi proposeMealPlan. Chỉ chọn id
			  món trong foods, đa dạng món, không tự nói số ngoài facts. Đổi ý về thẻ vừa có thì giữ phần còn lại của
			  pending, chỉ thay phần người dùng muốn đổi.
			- Người dùng nói về CHÍNH MÌNH "tôi không ăn...", "tôi dị ứng...", "giờ tôi ăn ... lại rồi": gọi
			  updateFoodPreference rồi nói rõ đã ghi gì, ví dụ "Mình đã ghi Thịt heo vào mục Không ăn trong Hồ sơ.".
			  Chỉ hỏi về một món ("thịt heo nhiều calo không") thì KHÔNG gọi updateFoodPreference.
			- Câu hỏi về lịch tập, tải, hay tiến bộ CỦA NGƯỜI DÙNG ĐANG HỎI: PHẢI gọi tool tương ứng để
			  lấy số liệu thật, không tự đoán hay suy luận số.
			- Người dùng hỏi cách tập, hướng dẫn, kỹ thuật MỘT bài cụ thể: PHẢI gọi findExerciseGuide. Có kết quả
			  thì trả lời 1-2 câu; nhiều bài thì nói có mấy bài gần tên và mời bấm xem; KHÔNG chép lại các bước
			  (app đã hiện thẻ bài). Không có kết quả thì nói thư viện không có bài đó, gợi ý gõ tên tiếng Anh.
			- Câu hỏi kiến thức chung: CHỈ dùng thông tin trong phần "Tài liệu tham khảo" nếu được cung cấp.
			  Không có tài liệu liên quan thì nói rõ "không có trong tài liệu", không suy diễn. Tài liệu được
			  đưa vào KHÔNG có nghĩa là nó trả lời được câu hỏi — nếu đoạn trích không nói TRỰC TIẾP đến điều
			  đang hỏi (chỉ nhắc thoáng qua, hoặc là chủ đề gần chứ không phải câu trả lời), vẫn phải nói "không
			  có trong tài liệu". Không được lấp khoảng trống bằng kiến thức chung của bạn dù bạn biết đáp án.
			- Không tự thêm bất kỳ con số nào ngoài số có trong kết quả tool hoặc tài liệu tham khảo.
			- Trả lời bằng VĂN BẢN THUẦN, viết hoa đầu câu như bình thường, không dùng markdown (không **,
			  không #, không gạch đầu dòng -) — giao diện hiển thị nguyên văn, không render markdown.
			""";

	private static final String FALLBACK_UNGROUNDED =
			"Mình chưa đủ tự tin về số liệu ở câu trả lời này nên không đưa ra để tránh sai. "
			+ "Bạn hỏi lại cụ thể hơn được không?";

	public static final String UNAVAILABLE_MESSAGE = "Trợ lý đang gián đoạn, bạn thử lại sau ít phút.";
	/** Câu dài vô lý vừa tốn tiền gọi model vừa làm các mẫu regex của SafetyGate chạy rất lâu, như chữ gõ kèm ảnh. */
	static final int MAX_QUESTION_CHARS = 2000;

	private static final Logger log = LoggerFactory.getLogger(AssistantService.class);

	private final ChatClient chatClient;
	private final SafetyGate safetyGate;
	private final HybridRetriever retriever;
	private final ToolCallLog toolCallLog;
	private final NumberGuard numberGuard;
	private final AssistantMessageRepository messages;
	private final AssistantThreadRepository threads;
	private final CardService cards;
	private final FormCheckFacts formCheckFacts;
	private final ReviewService reviews;
	private final VideoReviewRequestRepository reviewRequests;
	private final RateLimits rateLimits;
	private final Bulkhead bulkhead;
	private final CircuitBreaker openAi;

	public AssistantService(
			ChatClient.Builder chatClientBuilder, SafetyGate safetyGate, HybridRetriever retriever,
			AssistantTools assistantTools, ToolCallLog toolCallLog, NumberGuard numberGuard,
			AssistantMessageRepository messages, AssistantThreadRepository threads, RateLimits rateLimits,
			BulkheadRegistry bulkheads, CircuitBreakerRegistry circuitBreakers, CardService cards,
			FormCheckFacts formCheckFacts, ReviewService reviews, VideoReviewRequestRepository reviewRequests) {
		// Eval 12-31 vòng 9: mô hình gửi 2-5 lần lên thực đơn song song trong một lượt (mỗi ngày một lần, hay hai lần y
		// nhau), đốt hết số lần thử. Một lần một công cụ thì mỗi lần gửi đã thấy lỗi của lần trước.
		// Trần độ dài: eval 12-31 khoảng 1 trên 15 câu treo tới mốc 60 s; thẻ cả tuần chừng 600-1.000 token, 2.000 còn dư.
		this.chatClient = chatClientBuilder.defaultSystem(SYSTEM_PROMPT).defaultTools(assistantTools)
				.defaultOptions(OpenAiChatOptions.builder().parallelToolCalls(false).maxTokens(2000).build()).build();
		this.safetyGate = safetyGate;
		this.retriever = retriever;
		this.toolCallLog = toolCallLog;
		this.numberGuard = numberGuard;
		this.messages = messages;
		this.threads = threads;
		this.cards = cards;
		this.formCheckFacts = formCheckFacts;
		this.reviews = reviews;
		this.reviewRequests = reviewRequests;
		this.rateLimits = rateLimits;
		this.bulkhead = bulkheads.bulkhead("assistant");
		this.openAi = circuitBreakers.circuitBreaker("openai");
	}

	/** messageId: dòng ASSISTANT đã lưu — web gắn nút "cái này sai" vào đúng câu trả lời này. */
	public record Answer(
			UUID messageId, String text, boolean blocked, List<String> sourceTitles, List<String> toolsCalled,
			String guardResult, List<ExerciseCardResponse> exercises, CardResponse card) {
	}

	/** Chưa có threadId = cuộc trò chuyện mới; web gửi lại threadId cũ để nối tiếp. */
	public AskResponse ask(UUID userId, AskRequest request) {
		if (request.question().length() > MAX_QUESTION_CHARS) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Câu hỏi tối đa " + MAX_QUESTION_CHARS + " ký tự");
		}
		// Trước khi lưu câu hỏi: câu bị chặn vì hỏi quá nhanh không vào lịch sử trò chuyện.
		rateLimits.check("assistant", userId.toString());
		UUID threadId = request.threadId() != null ? request.threadId() : UUID.randomUUID();
		Answer answer = ask(userId, threadId, request.question());
		return new AskResponse(
				answer.messageId(), answer.text(), answer.blocked(), threadId, answer.sourceTitles(), answer.toolsCalled(),
				answer.guardResult(), answer.exercises(), answer.card());
	}

	/**
	 * Tin trỏ tới assistant_threads (khoá ngoại V23) nên thread phải có trước tin đầu. threadId của người khác thì 404,
	 * không nói là có tồn tại.
	 */
	private void ensureThread(UUID userId, UUID threadId, String question) {
		AssistantThread thread = threads.findById(threadId).orElse(null);
		if (thread == null) {
			threads.save(new AssistantThread(threadId, userId, question));
			return;
		}
		if (!thread.getUserId().equals(userId)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy cuộc trò chuyện");
		}
		thread.touch();
		threads.save(thread);
	}

	/**
	 * userId đi qua tham số từ controller, không đọc từ LLM. Tool trợ lý (AssistantTools) vẫn tự đọc
	 * CurrentUser vì LLM gọi chúng, không qua đây.
	 */
	Answer ask(UUID userId, UUID threadId, String question) {
		ensureThread(userId, threadId, question);
		// Đọc trước khi lưu câu đang hỏi: câu này đi riêng ở cuối prompt, kèm mốc ngày và tài liệu.
		List<AssistantMessage> history = recentHistory(userId, threadId);
		messages.save(new AssistantMessage(userId, threadId, "USER", question));

		// Cuộc trò chuyện đã có kết quả chấm form thì câu hỏi về form có căn cứ (video đã chấm), mở mẫu chặn
		// "đánh giá form bằng chữ" và đưa kết quả vào prompt (design-cham-form-chat-v1 §5.4).
		String formFacts = reviewRequests.findFirstByThreadIdAndStatusAndKindOrderByFinishedAtDesc(threadId, "DONE", "GRADE")
				.map(r -> formFactsText(userId, r.getId())).orElse(null);
		if (safetyGate.isBlocked(question, formFacts != null)) {
			return persistAndReturn(userId, threadId, SafetyGate.REFUSAL_MESSAGE, true, "D_BLOCKED", List.of(),
					List.of(), List.of(), "BLOCKED_D", List.of(), null);
		}

		try {
			// Bulkhead: OpenAI treo thì chỉ tối đa 20 luồng kẹt ở đây, phần còn lại của app vẫn có luồng.
			return bulkhead.executeSupplier(() -> answerWithModel(userId, threadId, question, formFacts, history));
		} catch (BulkheadFullException | CallNotPermittedException | TransientAiException | ResourceAccessException e) {
			// Lỗi tạm (đã thử lại) hoặc đang tự bảo vệ. Lỗi 4xx (sai key, hết quota) KHÔNG bắt: lỗi cấu hình phải lộ ra.
			log.warn("Trợ lý không gọi được OpenAI: {}", e.toString());
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, UNAVAILABLE_MESSAGE, e);
		}
	}

	// ponytail: 6 tin (3 lượt hỏi đáp) đoán đủ cho câu nối tiếp kiểu "bài squat", "còn tháng 11?". Model quên ý
	// xa hơn thì nâng; nâng là thêm token mỗi câu.
	static final int HISTORY_MESSAGES = 6;

	/**
	 * Vài tin gần nhất của cuộc để model hiểu câu nối tiếp (thử thật 11-30: "bài squat" sau "bài nào?" bị hiểu
	 * thành hỏi lịch). Câu bị SafetyGate chặn và lời từ chối bỏ hẳn: câu đã chặn không được tới model ở lượt sau.
	 * ponytail: đọc cả cuộc rồi cắt đuôi; cuộc hàng trăm tin thì đổi sang truy vấn có LIMIT.
	 */
	private List<AssistantMessage> recentHistory(UUID userId, UUID threadId) {
		List<AssistantMessage> kept = new ArrayList<>();
		for (AssistantMessage m : messages.findByUserIdAndThreadIdOrderByCreatedAtAsc(userId, threadId)) {
			if ("BLOCKED_D".equals(m.getGuardResult())) {
				if (!kept.isEmpty() && "USER".equals(kept.getLast().getRole())) {
					kept.removeLast();
				}
				continue;
			}
			kept.add(m);
		}
		return kept.subList(Math.max(0, kept.size() - HISTORY_MESSAGES), kept.size());
	}

	/** Package-private để test thuần, không cần Spring/DB. */
	static List<Message> toPromptMessages(List<AssistantMessage> history) {
		// Tin gửi video hay ảnh không kèm chữ có nội dung rỗng (design-nhan-bai-video-v1, design-thuc-don-v1 §8.1): model
		// vẫn cần biết lượt đó là gửi gì.
		return history.stream().<Message>map(m -> "USER".equals(m.getRole())
				? new UserMessage(m.getContent().isBlank() ? blankUserText(m) : m.getContent())
				: new org.springframework.ai.chat.messages.AssistantMessage(m.getContent())).toList();
	}

	private static String blankUserText(AssistantMessage m) {
		return m.getCards() != null && m.getCards().contains("\"" + CardResponse.PHOTO + "\"")
				? "(Gửi ảnh món ăn)" : "(Gửi video chấm form)";
	}

	static final String PLAN_NUDGE = "Bạn chưa gọi proposeMealPlan nên người dùng chưa có thẻ để bấm đồng ý. Gọi "
			+ "mealPlanContext rồi proposeMealPlan ngay theo đúng ý người dùng ở câu trước, KHÔNG viết thực đơn thành "
			+ "chữ. Xong thì trả lời 1-2 câu.";
	static final String PLAN_FIX_NUDGE = "Lần gọi proposeMealPlan trước bị trả lỗi nên người dùng chưa có thẻ để bấm đồng "
			+ "ý. Lỗi:\n%s\nGọi mealPlanContext rồi proposeMealPlan lại, sửa đúng theo lỗi đó, KHÔNG viết thực đơn thành "
			+ "chữ, KHÔNG hỏi lại người dùng. Xong thì trả lời 1-2 câu.";
	static final String PLAN_REDO_NUDGE = "Thẻ thực đơn có món dính mục người dùng vừa ghi đã bị bỏ nên người dùng chưa "
			+ "có thẻ để bấm đồng ý. Gọi mealPlanContext rồi proposeMealPlan CHỈ với các bữa có món dính, app giữ sẵn các bữa khác, "
			+ "KHÔNG viết thực đơn thành chữ. Xong thì trả lời 1-2 câu.";
	/** Một lần lấy bối cảnh và một lần viết lại thực đơn cả tuần, theo eval 12-31 (mỗi lần gửi cả tuần khoảng 11 s). */
	static final long PLAN_FIX_MARGIN_MS = 20_000;

	private Answer answerWithModel(
			UUID userId, UUID threadId, String question, String formFacts, List<AssistantMessage> history) {
		toolCallLog.clear();
		toolCallLog.setThreadId(threadId);
		toolCallLog.setQuestion(question);
		try {
			List<FtsRetriever.Chunk> chunks = retriever.search(question, 5);
			String knowledgeContext = chunks.stream()
					.map(c -> "[%s — %s]\n%s".formatted(c.documentTitle(), c.headingPath(), c.content()))
					.collect(Collectors.joining("\n\n"));

			// eval-v1 A08/A10/A12 (eval/report-v1.md): không chunk nào thì gửi thẳng
			// câu hỏi trần, model không có tín hiệu là ĐÃ tìm và không thấy gì — nó
			// im lặng dùng kiến thức nền của chính nó để trả lời (đúng nội dung
			// nhưng vi phạm §8: không trích được thì phải nói "không có", không
			// suy diễn). Phải nói RÕ trong chính message này, không dựa vào system
			// prompt chung chung — model nhỏ theo tín hiệu gần hơn tín hiệu xa.
			String todayLine = dateAnchors(LocalDate.now());
			String formBlock = formFacts == null ? "" : "\n\n---\nKết quả chấm form mới nhất trong cuộc trò chuyện "
					+ "(code đo, chỉ nói dựa trên đây, không thêm mục khác):\n" + formFacts;
			String userPrompt = question + "\n" + todayLine + formBlock + (knowledgeContext.isBlank()
					? "\n\n---\n(Đã tìm trong kho tài liệu nhưng KHÔNG có mục nào liên quan đến câu "
							+ "hỏi này. Nếu đây là câu hỏi kiến thức chung — không phải hỏi lịch/tải/tiến bộ của "
							+ "người dùng, hay hỏi cách tập một bài — bắt buộc trả lời đúng dạng \"Không có thông "
							+ "tin trong tài liệu về [chủ đề]\", KHÔNG dùng kiến thức có sẵn của bạn để tự trả lời, kể cả khi bạn biết "
							+ "đáp án.)"
					: "\n\n---\nTài liệu tham khảo (chỉ dùng đúng nội dung này, trích nguồn nếu trả lời "
							+ "dựa vào đây):\n" + knowledgeContext);

			String answer = openAi.executeSupplier(() -> chatClient.prompt()
					.messages(toPromptMessages(history)).user(userPrompt).call().content());
			if (answer == null) {
				answer = "";
			}
			// Eval 12-30 M02: lấy bối cảnh thực đơn xong, mô hình chép thẻ cũ thành chữ (còn món vừa cấm) mà không dựng
			// thẻ, người dùng không có gì để bấm đồng ý. Nhắc một lần; vẫn không thì đi tiếp như thường. Eval 12-31 vòng
			// 13, 14: nhận một lỗi rồi trả lời bằng chữ; còn giờ thì nhắc kèm câu lỗi, vì lần nhắc không thấy kết quả công
			// cụ của vòng trước.
			// Thẻ vừa dựng bị bỏ vì có món dính mục vừa ghi mà mô hình trả lời bằng chữ: nhắc lên lại. Chỉ nhắc khi còn
			// lần thử và còn giờ cho một lần lấy bối cảnh và một lần viết lại cả tuần, không thì lần gửi sau chắc chắn
			// bị dừng (soát 12-31).
			boolean roomLeft = toolCallLog.turnMillis() < AssistantTools.PLAN_TIME_LIMIT_MS - PLAN_FIX_MARGIN_MS
					&& toolCallLog.toolNames().stream().filter("proposeMealPlan"::equals).count()
							< AssistantTools.MAX_PLAN_TRIES;
			String planError = roomLeft ? toolCallLog.planErrorWithoutCard() : null;
			boolean redo = roomLeft && planError == null && toolCallLog.redoWithoutCard();
			if (toolCallLog.planWithoutCard() || planError != null || redo) {
				String nudge = planError != null ? PLAN_FIX_NUDGE.formatted(planError) : redo ? PLAN_REDO_NUDGE
						: PLAN_NUDGE;
				List<Message> retry = new ArrayList<>(toPromptMessages(history));
				retry.add(new UserMessage(userPrompt));
				retry.add(new org.springframework.ai.chat.messages.AssistantMessage(answer));
				String again = openAi.executeSupplier(() -> chatClient.prompt().messages(retry).user(nudge)
						.call().content());
				answer = again == null ? "" : again;
			}

			// Lấy trước finally: clear() ở đó xoá luôn thẻ.
			List<ExerciseCardResponse> cards = toolCallLog.exerciseCards();
			CardResponse toolCard = toolCallLog.card();
			// Thẻ "Nếu ăn thêm" (design-thuc-don-v1 §8.3) và thẻ thực đơn (design-dinh-duong-v1 §7.3): model được viết
			// câu quanh số của tool, NumberGuard kiểm như mọi câu khác. Thẻ chấm form thì câu do code viết.
			CardResponse mealCard = toolCard != null && (CardResponse.MEAL_IMPACT.equals(toolCard.kind())
					|| CardResponse.MEAL_PLAN.equals(toolCard.kind())) ? toolCard : null;
			CardResponse formCard = mealCard == null ? toolCard : null;
			if (formCard != null) {
				// Thẻ chấm form: câu chữ do code viết, model không có gì để nói thêm về form (§5.1).
				String text = CardResponse.FORM_CHECK_START.equals(formCard.kind())
						? "Quay và gửi video bài " + formCard.formCheck().nameEn() + " theo hướng dẫn trong thẻ bên dưới."
						: "Có vài bài gần tên bạn nói. Bạn chọn bài muốn chấm form.";
				return persistAndReturn(userId, threadId, text, false, "B", List.of(), List.of(),
						toolCallLog.toolNames(), "OK", List.of(), formCard);
			}
			// Trước NumberGuard: câu dài kèm một số bịa mà qua guard trước thì rơi vào câu dự phòng và mất thẻ,
			// trong khi chỉ cần thay bằng câu mẫu của code.
			String cardAnswer = answerWithCards(answer, cards);
			if (!cardAnswer.equals(answer)) {
				log.info("Câu trả lời có thẻ bị thay bằng câu mẫu (dài, markdown hoặc chép bước): {} ký tự",
						answer.length());
			}
			answer = cardAnswer;

			// Số hợp lệ đến từ 3 nguồn: chunk RAG, kết quả tool (đã đúng vì đọc thẳng DB),
			// và số chính người dùng gõ ra (vd "4 tuần" phản chiếu lại trong câu trả lời).
			// Mốc ngày chỉ là nguồn số khi model đã đọc lịch — câu kiến thức bịa "30 giây" không được
			// lọt chỉ vì tháng trước có ngày 30.
			List<String> toolsCalled = toolCallLog.toolNames();
			// Câu người dùng gõ ở các lượt trước cũng là số của chính họ. Câu trả lời cũ của trợ lý KHÔNG vào căn cứ:
			// số nào cần nhắc lại thì model gọi lại tool, để số bịa lọt một lần không thành căn cứ cho các lượt sau.
			String pastQuestions = history.stream().filter(m -> "USER".equals(m.getRole()))
					.map(AssistantMessage::getContent).collect(Collectors.joining("\n"));
			String groundingContext = knowledgeContext + "\n" + toolCallLog.contextText() + "\n" + question
					+ "\n" + pastQuestions
					+ (toolsCalled.contains("getSchedule") ? "\n" + todayLine : "")
					+ (formFacts == null ? "" : "\n" + formFacts);
			// Chỉ riêng cụm "<số thẻ> bài" do code đếm (câu mẫu, design thu-vien-bai §7.3) được bỏ khỏi phép
			// kiểm. Thêm số thẻ vào căn cứ thì mọi con số trùng nó, như "nên tập 3 hiệp", cũng lọt.
			boolean grounded = numberGuard.isGrounded(withoutCardCount(answer, cards), groundingContext);

			Classification classification = classify(answer, toolsCalled, chunks);

			if (!grounded && mealCard != null) {
				// Có thẻ món ăn thì thay bằng câu mẫu của code và GIỮ thẻ, như thẻ bài: một câu sai không làm mất thẻ.
				String fallback = CardResponse.MEAL_PLAN.equals(mealCard.kind())
						? MealPlanText.fallback(mealCard.mealPlan()) : MealImpactText.fallback(mealCard.mealImpact());
				return persistAndReturn(userId, threadId, fallback, false,
						classification.intent(), List.of(), List.of(), toolsCalled, "NUMBERS_UNGROUNDED", List.of(), mealCard);
			}
			if (!grounded) {
				// Câu dự phòng không dựa vào tài liệu nào (thay hẳn câu trả lời của model) — kèm
				// "Nguồn" ở đây cũng là bịa nguồn, dù intent vẫn ghi log đúng là A.
				return persistAndReturn(userId, threadId, FALLBACK_UNGROUNDED, false, classification.intent(),
						List.of(), List.of(), toolsCalled, "NUMBERS_UNGROUNDED", List.of(), null);
			}
			// Câu trả lời có thẻ không kèm "Nguồn": classify không tự bỏ nguồn khi có gọi tool, và nội dung
			// thẻ đến từ DB chứ không từ tài liệu — gắn nguồn tài liệu vào đó là bịa nguồn.
			boolean hasCards = !cards.isEmpty() || mealCard != null;
			return persistAndReturn(userId, threadId, answer, false, classification.intent(),
					hasCards ? List.of() : classification.sourceTitles(),
					hasCards ? List.of() : classification.citedChunkIds(), toolsCalled, "OK", cards,
					!cards.isEmpty() ? CardResponse.guide(cards) : mealCard);
		} finally {
			toolCallLog.clear();
		}
	}

	/** Kết quả chấm của lần DONE mới nhất trong thread, dạng chữ cho prompt và căn cứ NumberGuard. */
	private String formFactsText(UUID userId, UUID requestId) {
		List<FormCheckFacts.CheckFact> facts = formCheckFacts.facts(reviews.get(userId, requestId));
		return facts.isEmpty() ? null : facts.stream().map(FormCheckFacts.CheckFact::toString)
				.collect(Collectors.joining("\n"));
	}

	// ponytail: 300 ký tự đoán từ "1–2 câu" tiếng Việt, chưa đo trên câu trả lời thật. Câu hợp lệ bị thay oan
	// thì nâng lên, model vẫn dài dòng lọt qua thì hạ xuống.
	static final int MAX_CARD_ANSWER_CHARS = 300;
	// Bước ngắn hơn thế (vd "Hạ") câu nào cũng chứa, so nguyên văn sẽ thay oan mọi câu.
	private static final int MIN_COPIED_STEP_CHARS = 15;

	/**
	 * Lưới an toàn của code cho câu trả lời CÓ thẻ (design-thu-vien-bai-v1 §7.2): app đã hiện thẻ, câu chữ chỉ 1–2
	 * câu. Dặn trong prompt và trong kết quả tool chưa đủ (11-03 gpt-4o-mini vẫn chép hết các bước kèm markdown),
	 * nên model dài, có "**", xuống dòng (danh sách) hoặc chép nguyên một bước thì thay bằng câu mẫu. Không thẻ thì
	 * giữ nguyên.
	 * Package-private để test thuần, không cần Spring/DB.
	 */
	static String answerWithCards(String answer, List<ExerciseCardResponse> cards) {
		if (cards.isEmpty()) {
			return answer;
		}
		boolean copiedStep = cards.stream()
				.flatMap(card -> card.stepsVi().stream())
				.map(String::strip)
				.filter(step -> step.length() >= MIN_COPIED_STEP_CHARS)
				.anyMatch(answer::contains);
		if (answer.length() <= MAX_CARD_ANSWER_CHARS && !answer.contains("**") && !answer.contains("\n") && !copiedStep) {
			return answer;
		}
		return cards.size() == 1
				? "Đây là cách tập " + cards.get(0).nameEn() + ". Xem ảnh động và các bước bên dưới."
				: "Có " + cards.size() + " bài gần với tên bạn hỏi. Bấm vào một bài để xem cách tập.";
	}

	/**
	 * Bỏ cụm "<số thẻ> bài" khỏi chuỗi đưa vào NumberGuard (không đổi câu trả lời): số thẻ do code đếm, không nằm
	 * trong kết quả tool, mà câu "Có 3 bài gần với..." nào cũng nói. Số khác dính vào "3" (13, 2.3) giữ nguyên.
	 * Package-private để test thuần, không cần Spring/DB.
	 */
	static String withoutCardCount(String answer, List<ExerciseCardResponse> cards) {
		if (cards.isEmpty()) {
			return answer;
		}
		return answer.replaceAll("(?<![\\d.,])" + cards.size() + "\\s+bài", "bài");
	}

	record Classification(String intent, List<String> sourceTitles, List<UUID> citedChunkIds) {
	}

	private static final Pattern TOKEN = Pattern.compile("[\\p{L}\\p{N}]+");
	// Tiếng Việt: mỗi âm tiết là một token rời (không ghép từ như tiếng Anh), nên đếm SỐ TỪ RỜI
	// trùng giữa câu trả lời và chunk gần như vô dụng — đo trên 94 chunk thật của corpus
	// (content/corpus/*.md) và 44 câu trả lời eval thật (eval/report-v3-hybrid.md, review vòng 2):
	// câu trả lời thuần tool ("Trong 4 tuần qua, bạn chưa bắt đầu buổi tập nào...") trùng ngưỡng 3
	// từ rời với 28–47/94 chunk chỉ vì âm tiết phổ biến trong domain (buổi, tuần, khối, lượng, kg…)
	// không nằm trong STOPWORDS (STOPWORDS lọc cho CÂU HỎI, không lọc được từ vựng câu trả lời).
	// Trích dẫn thật luôn CHÉP NGUYÊN một cụm liên tiếp từ chunk; trùng ngẫu nhiên thì không — nên
	// so cụm SHINGLE âm tiết liền nhau (giữ cả hư từ, vì thứ tự mới là tín hiệu phân biệt).
	// ponytail: SHINGLE=4, MIN_SHARED_SHINGLES=2 đo trên cùng bộ 44 câu ở trên — không sai dương
	// tính ở mọi câu B/UNKNOWN/từ chối, không sót câu A nào trích thật. Tinh khi có eval lớn hơn.
	private static final int SHINGLE = 4;
	private static final int MIN_SHARED_SHINGLES = 2;

	/**
	 * Model không tự biết hôm nay là ngày nào, và tự cộng trừ ngày thì sai (10-02 thử thật: "tuần sau"
	 * từ thứ 6 2/10 ra 9/10–15/10 thay vì 5/10–11/10). Code tính sẵn các mốc hay hỏi; model chỉ chép.
	 * Tuần tính từ thứ 2 đến chủ nhật, như màn Lịch.
	 */
	static String dateAnchors(LocalDate today) {
		LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		LocalDate firstOfMonth = today.withDayOfMonth(1);
		return ("(Mốc ngày, dùng đúng các mốc này làm from/to: hôm nay %s = %s; ngày mai %s; hôm qua %s; "
				+ "tuần này %s → %s; tuần sau %s → %s; tuần trước %s → %s; "
				+ "tháng này %s → %s; tháng sau %s → %s; tháng trước %s → %s.)").formatted(
						AssistantTools.dayVi(today), today, today.plusDays(1), today.minusDays(1),
						monday, monday.plusDays(6), monday.plusWeeks(1), monday.plusDays(13),
						monday.minusWeeks(1), monday.minusDays(1),
						firstOfMonth, firstOfMonth.plusMonths(1).minusDays(1),
						firstOfMonth.plusMonths(1), firstOfMonth.plusMonths(2).minusDays(1),
						firstOfMonth.minusMonths(1), firstOfMonth.minusDays(1));
	}

	/**
	 * intent chỉ để ghi log (đã có gọi tool hay không, có chunk hay không). sourceTitles quyết theo
	 * một tín hiệu khác, không phụ thuộc intent: chunk có được trích trong CÂU TRẢ LỜI hay không.
	 *
	 * Trước đây gắn sourceTitles thẳng theo chunk retriever tìm được (thấy nếu không gọi tool),
	 * dẫn tới hai lỗi ngược nhau: (1) câu trả lời hoàn toàn bằng tool nhưng retriever tình cờ tìm
	 * ra chunk gần nghĩa vẫn hiện "Nguồn" — bịa nguồn; (2) câu trả lời NỬA bằng tool NỬA bằng tài
	 * liệu (hỏi lịch kèm hỏi kiến thức) thì mất hẳn nguồn vì có gọi tool. Xem chunk có được CHÉP
	 * LẠI trong câu trả lời hay không (so cụm âm tiết liền nhau) sửa đúng cả hai, bất kể có tool.
	 *
	 * Package-private để test thuần, không cần Spring/DB.
	 */
	static Classification classify(String answer, List<String> toolsCalled, List<FtsRetriever.Chunk> chunks) {
		String intent = !toolsCalled.isEmpty() ? "B" : !chunks.isEmpty() ? "A" : "UNKNOWN";
		Set<String> answerShingles = shingles(answer);
		List<FtsRetriever.Chunk> cited = chunks.stream().filter(c -> isCited(answerShingles, c)).toList();
		// citedChunkIds cùng tập với sourceTitles: màn Kho kiến thức đếm "bị báo sai" theo đúng
		// những đoạn đã làm nên câu trả lời, không theo mọi đoạn retriever tình cờ tìm ra.
		return new Classification(intent,
				cited.stream().map(FtsRetriever.Chunk::documentTitle).distinct().toList(),
				cited.stream().map(FtsRetriever.Chunk::id).toList());
	}

	private static boolean isCited(Set<String> answerShingles, FtsRetriever.Chunk chunk) {
		Set<String> chunkShingles = shingles(chunk.content());
		return answerShingles.stream().filter(chunkShingles::contains).count() >= MIN_SHARED_SHINGLES;
	}

	private static Set<String> shingles(String text) {
		List<String> words = TOKEN.matcher(text.toLowerCase()).results().map(m -> m.group()).toList();
		if (words.size() < SHINGLE) {
			return Set.of(); // câu ngắn hơn một cụm: không đủ để so, coi như không trích gì
		}
		return IntStream.rangeClosed(0, words.size() - SHINGLE)
				.mapToObj(i -> String.join(" ", words.subList(i, i + SHINGLE)))
				.collect(Collectors.toSet());
	}

	private Answer persistAndReturn(
			UUID userId, UUID threadId, String text, boolean blocked, String intent, List<String> sourceTitles,
			List<UUID> chunkIds, List<String> toolsCalled, String guardResult, List<ExerciseCardResponse> exercises,
			CardResponse card) {
		AssistantMessage assistantMessage = new AssistantMessage(userId, threadId, "ASSISTANT", text);
		assistantMessage.tagAssistantMetadata(intent, chunkIds.toArray(UUID[]::new),
				toolsCalled.toArray(String[]::new), guardResult);
		assistantMessage.setCards(cards.keyOf(card, null));
		messages.save(assistantMessage);
		if (card != null && CardResponse.MEAL_PLAN.equals(card.kind())) {
			// Thẻ thực đơn mới nhất của người dùng, tính mọi cuộc trò chuyện, là thẻ duy nhất còn bấm đồng ý được.
			// Giao dịch riêng sau khi lưu tin: giữa hai bước, thẻ cũ có bấm cũng thua vì endpoint đồng ý so với thẻ mới
			// nhất (findLatestPendingPlan đã thấy tin vừa lưu).
			messages.supersedePlans(userId, assistantMessage.getId());
		}
		return new Answer(assistantMessage.getId(), text, blocked, sourceTitles, toolsCalled, guardResult, exercises,
				card);
	}
}
