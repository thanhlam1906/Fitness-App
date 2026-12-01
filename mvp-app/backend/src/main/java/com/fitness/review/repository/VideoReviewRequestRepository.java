package com.fitness.review.repository;

import com.fitness.review.entity.VideoReviewRequest;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface VideoReviewRequestRepository extends JpaRepository<VideoReviewRequest, UUID> {

	Optional<VideoReviewRequest> findByIdAndUserId(UUID id, UUID userId);

	/** Màn chấm form (web, mobile) chỉ hiện các lần gửi gần đây, và poll danh sách này khi có lần đang chấm. */
	List<VideoReviewRequest> findTop20ByUserIdOrderByCreatedAtDesc(UUID userId);

	long countByUserIdAndKindAndCreatedAtAfter(UUID userId, String kind, Instant since);

	/** Chấm form trong trợ lý: các lần chấm của một cuộc trò chuyện, cũ trước. */
	List<VideoReviewRequest> findByThreadIdOrderByCreatedAtAsc(UUID threadId);

	/** Lần chấm xong mới nhất của cuộc trò chuyện: có thì mở câu hỏi về form (SafetyGate). */
	// kind GRADE: lần nhận bài (DETECT) không có mục chấm, lấy nó làm "lần chấm mới nhất" là che mất kết quả thật.
	Optional<VideoReviewRequest> findFirstByThreadIdAndStatusAndKindOrderByFinishedAtDesc(
			UUID threadId, String status, String kind);

	@Query("select r from VideoReviewRequest r where r.status = 'PROCESSING' and r.startedAt < :before")
	List<VideoReviewRequest> findStuck(Instant before);

	/**
	 * Tổng quan admin: lượt chấm xong theo bài từ `since`, chỉ người tập (admin chấm thử không tính).
	 * Cột: exerciseId, tên, số lượt, số người.
	 */
	@Query(value = """
			select e.id, e.name_en, count(*), count(distinct r.user_id)
			from video_review_requests r
			join exercises e on e.id = r.exercise_id
			join users u on u.id = r.user_id
			where r.status = 'DONE' and u.role = 'USER' and r.created_at >= :since
			group by e.id, e.name_en""", nativeQuery = true)
	List<Object[]> doneCountsByExerciseSince(Instant since);
}
