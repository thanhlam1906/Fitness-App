package com.fitness.review.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * Bảng video_review_requests, V1__init.sql — một yêu cầu chấm form (1–3 clip
 * cùng một bài). Trạng thái do analyzer đổi (PENDING → PROCESSING → DONE /
 * FAILED / REJECTED); backend chỉ tạo dòng PENDING rồi đọc kết quả.
 */
@Entity
@Table(name = "video_review_requests")
public class VideoReviewRequest {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "user_id", nullable = false)
	private UUID userId;

	// null ở yêu cầu cũ gửi từ màn camera khi LLM còn đoán bài (V11).
	@Column(name = "exercise_id")
	private UUID exerciseId;

	@Column(nullable = false)
	private String status = "PENDING";

	@Column(name = "reject_reason")
	private String rejectReason;

	@Column
	private String error;

	@Column(nullable = false)
	private short attempts;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt = Instant.now();

	@Column(name = "started_at")
	private Instant startedAt;

	@Column(name = "finished_at")
	private Instant finishedAt;

	@Column(name = "thread_id")
	private UUID threadId;

	/** Lần chấm trước cùng bài khi người tập "Gửi thêm video": analyzer gộp video hợp lệ của lần đó. */
	@Column(name = "parent_request_id")
	private UUID parentRequestId;

	/** GRADE: chấm theo bài. DETECT: chỉ nhận nhóm động tác của video gửi khi chưa biết bài (V24), không chấm. */
	@Column(nullable = false)
	private String kind = "GRADE";

	/** Bộ số analyzer ghi; backend chỉ đọc để trả lý do từng video (design-cham-form-chat-v1 §5.4). */
	@JdbcTypeCode(SqlTypes.JSON)
	@Column(columnDefinition = "jsonb", insertable = false, updatable = false)
	private String features;

	protected VideoReviewRequest() {
	}

	public VideoReviewRequest(UUID userId, UUID exerciseId) {
		this.userId = userId;
		this.exerciseId = exerciseId;
	}

	public VideoReviewRequest(UUID userId, UUID exerciseId, UUID threadId, UUID parentRequestId) {
		this(userId, exerciseId);
		this.threadId = threadId;
		this.parentRequestId = parentRequestId;
	}

	public static VideoReviewRequest detect(UUID userId, UUID threadId) {
		VideoReviewRequest r = new VideoReviewRequest(userId, null, threadId, null);
		r.kind = "DETECT";
		return r;
	}

	public String getKind() {
		return kind;
	}

	public UUID getThreadId() {
		return threadId;
	}

	public UUID getParentRequestId() {
		return parentRequestId;
	}

	public String getFeatures() {
		return features;
	}

	public UUID getId() {
		return id;
	}

	public UUID getUserId() {
		return userId;
	}

	public UUID getExerciseId() {
		return exerciseId;
	}

	public String getStatus() {
		return status;
	}

	public String getRejectReason() {
		return rejectReason;
	}

	public String getError() {
		return error;
	}

	public short getAttempts() {
		return attempts;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getFinishedAt() {
		return finishedAt;
	}

	/** Job dọn hàng đợi: analyzer chết giữa chừng thì trả về PENDING hoặc bỏ cuộc. */
	public void requeue() {
		this.status = "PENDING";
		this.startedAt = null;
	}

	public void fail(String error) {
		this.status = "FAILED";
		this.error = error;
		this.finishedAt = Instant.now();
	}
}
