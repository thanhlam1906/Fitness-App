package com.fitness.assistant.repository;

import com.fitness.assistant.entity.AssistantMessage;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

public interface AssistantMessageRepository extends JpaRepository<AssistantMessage, UUID> {

	/**
	 * Khoá dòng tin khi ghi "đã ăn" từ thẻ (design-thuc-don-v1 §8.2): hai lần bấm cùng lúc (bấm đúp, hai tab) thì lần
	 * sau đợi lần trước xong, thấy thẻ đã ghi và trả 409 thay vì ghi trùng món.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select m from AssistantMessage m where m.id = :id")
	Optional<AssistantMessage> findByIdForUpdate(UUID id);

	/**
	 * Thẻ thực đơn đang chờ đồng ý mới nhất của người dùng, tính mọi cuộc trò chuyện (design-dinh-duong-v1 §7.3): bối
	 * cảnh cho lần đổi ý "giữ phần còn lại", và mốc để thẻ cũ hơn không áp dụng được.
	 * ponytail: lọc jsonb theo từng tin của người dùng, không index trên cards; thêm index biểu thức khi chậm.
	 */
	@Query(value = """
			select * from assistant_messages
			where user_id = :userId and cards->>'kind' = 'MEAL_PLAN' and cards->'mealPlan'->>'status' = 'PROPOSED'
			order by created_at desc limit 1""", nativeQuery = true)
	Optional<AssistantMessage> findLatestPendingPlan(UUID userId);

	/** Có thẻ thực đơn mới thì các thẻ đang chờ khác của người dùng thôi bấm được, hiện "Đã có đề xuất mới". */
	@Transactional
	@Modifying
	@Query(value = """
			update assistant_messages set cards = jsonb_set(cards, '{mealPlan,status}', '"SUPERSEDED"')
			where user_id = :userId and id <> :keepId and cards->>'kind' = 'MEAL_PLAN'
			  and cards->'mealPlan'->>'status' = 'PROPOSED'""", nativeQuery = true)
	int supersedePlans(UUID userId, UUID keepId);

	/** Bộ nhớ hội thoại — N lượt gần nhất cùng thread, §6. */
	List<AssistantMessage> findByUserIdAndThreadIdOrderByCreatedAtAsc(UUID userId, UUID threadId);

	/** Tin nhận xét của một lần chấm (unique index V23): đã có thì API nhận xét trả lại, không gọi LLM lần nữa. */
	Optional<AssistantMessage> findFirstByReviewRequestIdAndRole(UUID reviewRequestId, String role);

	/** Câu hỏi đứng ngay trước một câu trả lời: chép kèm góp ý "cái này sai" (FeedbackService). */
	Optional<AssistantMessage> findFirstByThreadIdAndRoleAndCreatedAtLessThanEqualOrderByCreatedAtDesc(
			UUID threadId, String role, Instant createdAt);

	/**
	 * Tổng quan admin: số câu người tập gửi trợ lý từ `since`, theo ngày (múi `zone`) và người. Giữ cột
	 * người để đếm số người khác nhau trong cả tuần. Cột: ngày, userId, số câu.
	 * ponytail: số dòng = ngày × người hỏi và quét cả bảng (chưa có index created_at). Khi chậm: gom điểm
	 * ngay trong SQL và thêm index (created_at) WHERE role = 'USER'.
	 */
	@Query(value = """
			select cast(m.created_at at time zone :zone as date), m.user_id, count(*)
			from assistant_messages m
			join users u on u.id = m.user_id
			where m.role = 'USER' and u.role = 'USER' and m.created_at >= :since
			group by 1, 2""", nativeQuery = true)
	List<Object[]> questionsByDayAndUserSince(Instant since, String zone);
}
