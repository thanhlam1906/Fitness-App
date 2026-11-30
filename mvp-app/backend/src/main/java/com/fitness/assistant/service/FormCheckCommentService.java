package com.fitness.assistant.service;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.MessageResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.entity.AssistantThread;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.repository.AssistantThreadRepository;
import com.fitness.assistant.service.retrieval.FtsRetriever;
import com.fitness.assistant.service.retrieval.HybridRetriever;
import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.review.dto.ReviewResponse;
import com.fitness.review.service.ReviewService;
import io.github.resilience4j.bulkhead.Bulkhead;
import io.github.resilience4j.bulkhead.BulkheadRegistry;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Tin nhận xét sau một lần chấm form (design-cham-form-chat-v1 §5.4): thẻ kết quả do code dựng, nhận xét của LLM chỉ
 * dựa trên mục có video hợp lệ, câu nhắc video lỗi và câu hỏi góc thiếu do code viết. Mỗi lần chấm đúng một tin
 * (unique index V23), kể cả khi hai tab gọi cùng lúc.
 */
@Service
public class FormCheckCommentService {

	static final String COMMENT_FALLBACK = "Kết quả từng mục ở thẻ phía trên.";
	static final String COMMENT_UNAVAILABLE = "Chưa tạo được nhận xét lúc này, kết quả từng mục ở thẻ trên.";
	// ponytail: 600 ký tự đoán từ "2–4 câu" tiếng Việt, chưa đo trên câu thật. Câu hợp lệ bị thay oan thì nâng lên.
	static final int MAX_COMMENT_CHARS = 600;
	static final String DETECT_UNKNOWN = "Mình chưa nhận ra bài trong video. Bạn gõ tên bài muốn chấm, ví dụ \"push-up\".";
	// Tên nhóm cho câu "Video giống bài ...", cùng nghĩa FAMILY_NAME_VI của analyzer (pipeline/validity.py).
	private static final Map<String, String> FAMILY_NAME_VI = Map.of("SQUAT", "squat", "PUSHUP", "chống đẩy", "LUNGE",
			"lunge");

	private static final String SYSTEM = """
			Bạn viết nhận xét ngắn cho kết quả chấm form một bài tập, tiếng Việt, văn bản thuần, viết hoa đầu câu,
			không markdown. Kết quả do hệ thống đo và so với ngưỡng, bạn KHÔNG chấm lại và KHÔNG đổi kết luận.
			""";

	private static final Logger log = LoggerFactory.getLogger(FormCheckCommentService.class);

	private final ChatClient chatClient;
	private final AssistantThreadRepository threads;
	private final AssistantMessageRepository messages;
	private final ReviewService reviews;
	private final FormCheckFacts facts;
	private final CardService cards;
	private final HybridRetriever retriever;
	private final NumberGuard numberGuard;
	private final Bulkhead bulkhead;
	private final CircuitBreaker openAi;
	private final ExerciseRepository exercises;
	// ponytail: khoá trong một JVM, đủ khi backend chạy một instance; nhiều instance thì đổi sang pg_advisory_xact_lock.
	// Không có khoá thì hai tab cùng thấy "chưa có tin" trong lúc chờ model và cùng gọi model (code-reviewer 11-30 #1).
	private final ConcurrentHashMap<UUID, Object> commentLocks = new ConcurrentHashMap<>();

	public FormCheckCommentService(ChatClient.Builder chatClientBuilder, AssistantThreadRepository threads,
			AssistantMessageRepository messages, ReviewService reviews, FormCheckFacts facts, CardService cards,
			HybridRetriever retriever, NumberGuard numberGuard, BulkheadRegistry bulkheads,
			CircuitBreakerRegistry circuitBreakers, ExerciseRepository exercises) {
		// Không gắn tool: nhận xét chỉ được dựa trên kết quả code đưa vào prompt.
		this.chatClient = chatClientBuilder.defaultSystem(SYSTEM).build();
		this.threads = threads;
		this.messages = messages;
		this.reviews = reviews;
		this.facts = facts;
		this.cards = cards;
		this.retriever = retriever;
		this.numberGuard = numberGuard;
		this.bulkhead = bulkheads.bulkhead("assistant");
		this.openAi = circuitBreakers.circuitBreaker("openai");
		this.exercises = exercises;
	}

	public MessageResponse comment(UUID userId, UUID threadId, UUID requestId) {
		AssistantThread thread = threads.findByIdAndUserId(threadId, userId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy cuộc trò chuyện"));
		ReviewResponse review = reviews.get(userId, requestId);
		if (!threadId.equals(review.threadId())) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu chấm");
		}
		if (!List.of("DONE", "REJECTED").contains(review.status())) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Lần chấm chưa xong");
		}
		Object lock = commentLocks.computeIfAbsent(requestId, k -> new Object());
		synchronized (lock) {
			try {
				AssistantMessage existing = messages.findFirstByReviewRequestIdAndRole(requestId, "ASSISTANT").orElse(null);
				return existing != null ? toResponse(existing, review) : create(thread, userId, threadId, requestId, review);
			} finally {
				commentLocks.remove(requestId);
			}
		}
	}

	private MessageResponse create(AssistantThread thread, UUID userId, UUID threadId, UUID requestId,
			ReviewResponse review) {
		String text;
		CardResponse card;
		if ("DETECT".equals(review.kind())) {
			Detected d = detected(userId, requestId);
			text = d.text();
			card = d.card();
		} else {
			text = Stream.of(llmComment(review), facts.invalidClipText(review), facts.missingViewText(review))
					.filter(s -> s != null && !s.isBlank()).collect(Collectors.joining("\n\n"));
			card = CardResponse.result(review);
		}
		AssistantMessage message = new AssistantMessage(userId, threadId, "ASSISTANT", text);
		message.tagAssistantMetadata("B", new UUID[0], new String[0], "OK");
		message.setReviewRequestId(requestId);
		message.setCards(cards.keyOf(card, requestId));
		try {
			messages.saveAndFlush(message);
		} catch (DataIntegrityViolationException e) {
			// Tab khác vừa tạo tin cho đúng lần chấm này: trả tin đó. Không có tin nào thì vi phạm là khoá ngoại
			// thread_id: người tập vừa xoá cuộc trò chuyện trong lúc chờ model (code-reviewer 11-30 #3).
			return toResponse(messages.findFirstByReviewRequestIdAndRole(requestId, "ASSISTANT").orElseThrow(
					() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy cuộc trò chuyện")), review);
		}
		thread.touch();
		threads.save(thread);
		return toResponse(message, review);
	}

	private record Detected(String text, CardResponse card) {
	}

	/**
	 * Tin sau lần nhận bài (design-nhan-bai-video-v1 §4): câu và thẻ do code dựng từ nhóm analyzer nhận ra và bài chấm
	 * được của nhóm đó. Không gọi model: LLM không được đoán bài.
	 */
	private Detected detected(UUID userId, UUID requestId) {
		String family = reviews.detectedFamily(userId, requestId);
		List<Exercise> found = family == null ? List.of()
				: exercises.findByMovementFamilyAndActiveTrueAndAnalyzableTrueOrderByNameEn(family);
		if (found.isEmpty()) {
			return new Detected(DETECT_UNKNOWN, null);
		}
		if (found.size() == 1) {
			Exercise e = found.get(0);
			return new Detected("Video giống bài " + e.getNameEn() + ". Bạn muốn chấm form bài này phải không? Quay lại "
					+ "đủ góc theo hướng dẫn dưới đây. Không phải bài này thì gõ tên bài.", cards.start(e));
		}
		return new Detected("Video giống bài " + FAMILY_NAME_VI.getOrDefault(family, family.toLowerCase())
				+ ". Bạn muốn chấm form bài nào? Chọn bài để xem cách quay đủ góc rồi gửi lại video.", cards.pick(found));
	}

	/** Thẻ dựng lại từ khoá đã lưu: tin nhận bài mang thẻ chọn bài hay thẻ hướng dẫn, không phải thẻ kết quả. */
	private MessageResponse toResponse(AssistantMessage m, ReviewResponse review) {
		return new MessageResponse(m.getId(), m.getRole(), m.getContent(), List.of(),
				cards.build(m.getCards(), m.getUserId()), m.getCreatedAt());
	}

	/** null khi không có video hợp lệ nào: không có gì cho LLM nhận xét. */
	private String llmComment(ReviewResponse review) {
		List<FormCheckFacts.CheckFact> valid = facts.facts(review);
		if (!"DONE".equals(review.status()) || valid.isEmpty()) {
			return null;
		}
		String factText = valid.stream().map(FormCheckFactsText::line).collect(Collectors.joining("\n"));
		String weak = valid.stream().filter(f -> !"PASS".equals(f.verdict())).map(FormCheckFacts.CheckFact::name)
				.collect(Collectors.joining(" "));
		List<FtsRetriever.Chunk> chunks = weak.isBlank() ? List.of() : retriever.search(weak, 3);
		String docs = chunks.stream().map(FtsRetriever.Chunk::content).collect(Collectors.joining("\n\n"));
		// Mọi mục đạt mà vẫn dặn "nói mục chưa đạt trước" thì model bịa ra một mục chưa đạt (chạy thật 11-30).
		String task = weak.isBlank()
				? "Mọi mục trong danh sách trên đều đạt. Viết 1–2 câu khen ngắn về đúng các mục đó, không nói mục nào "
						+ "chưa đạt, không bày lỗi mới, không nói \"tất cả\" hay \"mọi tiêu chí\" vì có thể còn mục chưa chấm."
				: "Viết 2–4 câu: nói mục chưa đạt quan trọng nhất trước, lời khuyên lấy từ câu nhắc của mục và tài liệu.";
		String prompt = "Bài: " + review.exerciseName() + "\nKết quả từng mục (code đo):\n" + factText
				+ (docs.isBlank() ? "" : "\n\nTài liệu tham khảo:\n" + docs)
				+ "\n\n" + task + " Không thêm số nào. Không nói về mục không có trong danh sách trên, không nói về góc "
				+ "quay hay video khác. Văn bản thuần, không markdown.";
		String answer;
		try {
			answer = bulkhead.executeSupplier(() -> openAi.executeSupplier(
					() -> chatClient.prompt().user(prompt).call().content()));
		} catch (RuntimeException e) {
			log.warn("Không tạo được nhận xét chấm form: {}", e.toString());
			return COMMENT_UNAVAILABLE;
		}
		String grounding = valid.stream().map(Objects::toString).collect(Collectors.joining("\n")) + "\n" + docs;
		return guard(answer, valid, facts.notApplicableNames(review), grounding, numberGuard);
	}

	/**
	 * Lưới chặn của code (spec §5.4): số không có căn cứ, nhắc mục không được chấm, nói ngược kết luận, dài hay có
	 * markdown thì thay bằng câu mẫu. So sau khi bỏ dấu, dấu câu và chữ thường để "goi chum" hay `"Gối chụm" chưa đạt`
	 * (tên mục trong ngoặc, chạy thật 11-30) cũng bị bắt.
	 * ponytail: "nói ngược" chỉ bắt dạng "<mục> đạt" / "<mục> chưa đạt"; thẻ code dựng vẫn là nguồn đúng.
	 */
	static String guard(String answer, List<FormCheckFacts.CheckFact> valid, List<String> forbiddenNames,
			String grounding, NumberGuard numberGuard) {
		if (answer == null || answer.isBlank() || answer.length() > MAX_COMMENT_CHARS || answer.contains("**")
				|| answer.contains("#")) {
			return COMMENT_FALLBACK;
		}
		if (!numberGuard.isGrounded(answer, grounding)) {
			return COMMENT_FALLBACK;
		}
		String folded = plain(answer);
		for (String name : forbiddenNames) {
			if (name != null && folded.contains(plain(name))) {
				return COMMENT_FALLBACK;
			}
		}
		if (valid.stream().allMatch(f -> "PASS".equals(f.verdict())) && folded.contains("chua dat")) {
			return COMMENT_FALLBACK;
		}
		for (FormCheckFacts.CheckFact f : valid) {
			String n = plain(f.name());
			boolean saysFail = folded.contains(n + " chua dat");
			boolean saysPass = !saysFail && folded.matches(".*" + java.util.regex.Pattern.quote(n) + " (da )?dat.*");
			if (("FAIL".equals(f.verdict()) || "WARN".equals(f.verdict())) && saysPass) {
				return COMMENT_FALLBACK;
			}
			if ("PASS".equals(f.verdict()) && saysFail) {
				return COMMENT_FALLBACK;
			}
		}
		return answer.strip();
	}

	/** Chữ thường, bỏ dấu, dấu câu thành khoảng trắng: so tên mục không phụ thuộc cách LLM trích dẫn. */
	private static String plain(String s) {
		return SafetyGate.fold(s).replaceAll("[^a-z0-9]+", " ").strip();
	}

	/** Một dòng mục cho prompt. */
	private static final class FormCheckFactsText {
		static String line(FormCheckFacts.CheckFact f) {
			return f.name() + " | " + f.verdictVi()
					+ (f.worstRep() == null ? "" : " | rep xấu nhất " + f.worstRep() + ": " + f.worstValue() + "°")
					+ (f.range() == null ? "" : " | cần " + f.range())
					+ (f.cue() == null ? "" : " | câu nhắc: " + f.cue());
		}
	}
}
