package com.fitness.feedback.entity;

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
 * Bảng cue_feedback, V1__init.sql — nút "góp ý này sai". Dùng chung cho CẢ
 * kết quả chấm form (C6), quyết định tải LẪN câu trả lời trợ lý (V12): đặc tả yêu
 * cầu nút này ở mọi góp ý do máy sinh ra, nên một bảng thay vì ba. DB ép đúng một
 * trong ba id khác null (CHECK num_nonnulls = 1).
 */
@Entity
@Table(name = "cue_feedback")
public class CueFeedback {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "user_id", nullable = false)
	private UUID userId;

	@Column(name = "review_result_id")
	private UUID reviewResultId;

	@Column(name = "load_decision_id")
	private UUID loadDecisionId;

	@Column(name = "assistant_message_id")
	private UUID assistantMessageId;

	@Column(name = "is_wrong", nullable = false)
	private boolean wrong;

	@Column
	private String note;

	/** Chép lúc bấm để góp ý còn nguyên khi người tập xoá cuộc trò chuyện (design-cham-form-chat-v1 §8). */
	@Column(name = "answer_snapshot")
	private String answerSnapshot;

	@Column(name = "question_snapshot")
	private String questionSnapshot;

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(name = "chunk_ids_snapshot", columnDefinition = "uuid[]")
	private UUID[] chunkIdsSnapshot;

	/** Mức nên ăn lúc bấm "cái này sai" (design-thuc-don-v1 §6): mức không lưu bảng nên chụp lại đầu vào và 4 số. */
	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "nutrition_target_snapshot", columnDefinition = "jsonb")
	private String nutritionTargetSnapshot;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt = Instant.now();

	protected CueFeedback() {
	}

	public CueFeedback(
			UUID userId, UUID reviewResultId, UUID loadDecisionId, UUID assistantMessageId, boolean wrong, String note) {
		this.userId = userId;
		this.reviewResultId = reviewResultId;
		this.loadDecisionId = loadDecisionId;
		this.assistantMessageId = assistantMessageId;
		this.wrong = wrong;
		this.note = note;
	}

	public void snapshotAnswer(String question, String answer, UUID[] chunkIds) {
		this.questionSnapshot = question;
		this.answerSnapshot = answer;
		this.chunkIdsSnapshot = chunkIds;
	}

	public void snapshotNutritionTarget(String json) {
		this.nutritionTargetSnapshot = json;
	}

	public String getAnswerSnapshot() {
		return answerSnapshot;
	}

	public UUID getId() {
		return id;
	}
}
