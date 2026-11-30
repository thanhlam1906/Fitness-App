package com.fitness.assistant.service;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.MessageResponse;
import com.fitness.assistant.dto.ThreadDetailResponse;
import com.fitness.assistant.dto.ThreadSummaryResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.entity.AssistantThread;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.repository.AssistantThreadRepository;
import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.review.dto.ReviewResponse;
import com.fitness.review.service.ReviewService;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Cuộc trò chuyện lưu trên máy chủ (design-cham-form-chat-v1 §5.5): danh sách, mở lại kèm thẻ, xoá hẳn, chọn bài để
 * chấm form. Mọi truy cập theo userId; thread của người khác trả 404 như không tồn tại.
 */
@Service
public class AssistantThreadService {

	static final int PAGE_SIZE = 20;

	private final AssistantThreadRepository threads;
	private final AssistantMessageRepository messages;
	private final CardService cards;
	private final ReviewService reviews;
	private final ExerciseRepository exercises;
	private final JdbcTemplate jdbc;

	public AssistantThreadService(AssistantThreadRepository threads, AssistantMessageRepository messages,
			CardService cards, ReviewService reviews, ExerciseRepository exercises, JdbcTemplate jdbc) {
		this.threads = threads;
		this.messages = messages;
		this.cards = cards;
		this.reviews = reviews;
		this.exercises = exercises;
		this.jdbc = jdbc;
	}

	public List<ThreadSummaryResponse> list(UUID userId, int page) {
		return threads.findByUserIdOrderByUpdatedAtDesc(userId, PageRequest.of(Math.max(page, 0), PAGE_SIZE)).stream()
				.map(t -> new ThreadSummaryResponse(t.getId(), t.getTitle(), t.getUpdatedAt())).toList();
	}

	public ThreadDetailResponse detail(UUID userId, UUID threadId) {
		AssistantThread thread = owned(userId, threadId);
		List<AssistantMessage> rows = messages.findByUserIdAndThreadIdOrderByCreatedAtAsc(userId, threadId);
		Map<UUID, String> titles = documentTitles(rows);
		List<MessageResponse> out = rows.stream().map(m -> new MessageResponse(m.getId(), m.getRole(), m.getContent(),
				m.getChunkIds() == null ? List.of() : Arrays.stream(m.getChunkIds()).map(titles::get)
						.filter(Objects::nonNull).distinct().toList(),
				cards.build(m.getCards(), userId), m.getCreatedAt())).toList();
		Set<UUID> commented = rows.stream().map(AssistantMessage::getReviewRequestId).filter(Objects::nonNull)
				.collect(Collectors.toSet());
		// FAILED không bao giờ có tin nhận xét (API trả 409): để lại thì thẻ lỗi đứng mãi dưới mọi câu hỏi mới.
		List<ReviewResponse> pending = reviews.forThread(userId, threadId).stream()
				.filter(r -> !commented.contains(r.id()) && !"FAILED".equals(r.status())).toList();
		return new ThreadDetailResponse(thread.getId(), thread.getTitle(), out, pending);
	}

	/** Xoá hẳn: tin xoá theo (CASCADE), lần chấm giữ với thread_id về NULL, góp ý giữ bản chép (V23). */
	@Transactional
	public void delete(UUID userId, UUID threadId) {
		threads.delete(owned(userId, threadId));
	}

	/** Bấm một bài trong thẻ chọn bài: hiện thẻ chấm form của bài đó, không qua LLM. */
	@Transactional
	public MessageResponse pick(UUID userId, UUID threadId, UUID exerciseId) {
		AssistantThread thread = owned(userId, threadId);
		Exercise exercise = exercises.findById(exerciseId).filter(CardService::gradable)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Bài này chưa chấm form được"));
		CardResponse card = cards.start(exercise);
		AssistantMessage message = new AssistantMessage(userId, threadId, "ASSISTANT",
				"Quay và gửi video bài " + exercise.getNameEn() + " theo hướng dẫn trong thẻ bên dưới.");
		message.tagAssistantMetadata("B", new UUID[0], new String[0], "OK");
		message.setCards(cards.keyOf(card, null));
		messages.save(message);
		thread.touch();
		threads.save(thread);
		return new MessageResponse(message.getId(), message.getRole(), message.getContent(), List.of(), card,
				message.getCreatedAt());
	}

	AssistantThread owned(UUID userId, UUID threadId) {
		return threads.findByIdAndUserId(threadId, userId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy cuộc trò chuyện"));
	}

	/** Tên tài liệu của các đoạn đã trích, một query cho cả cuộc trò chuyện. */
	private Map<UUID, String> documentTitles(List<AssistantMessage> rows) {
		UUID[] ids = rows.stream().filter(m -> m.getChunkIds() != null).flatMap(m -> Arrays.stream(m.getChunkIds()))
				.distinct().toArray(UUID[]::new);
		if (ids.length == 0) {
			return Map.of();
		}
		return jdbc.query("SELECT c.id, d.title FROM doc_chunks c JOIN documents d ON d.id = c.document_id "
				+ "WHERE c.id = ANY(?)", ps -> ps.setArray(1, ps.getConnection().createArrayOf("uuid", ids)),
				rs -> {
					Map<UUID, String> out = new java.util.HashMap<>();
					while (rs.next()) {
						out.put(rs.getObject(1, UUID.class), rs.getString(2));
					}
					return out;
				});
	}
}
