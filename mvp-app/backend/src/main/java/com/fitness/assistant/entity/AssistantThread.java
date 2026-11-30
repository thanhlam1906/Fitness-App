package com.fitness.assistant.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Một cuộc trò chuyện của người tập (V23). Tin nằm ở assistant_messages, xoá thread là xoá tin theo (CASCADE). */
@Entity
@Table(name = "assistant_threads")
public class AssistantThread {

	/** Tiêu đề lấy chừng này ký tự đầu của câu hỏi đầu tiên: đủ nhận ra cuộc nào trong danh sách. */
	public static final int TITLE_MAX = 60;

	@Id
	private UUID id;

	@Column(name = "user_id", nullable = false)
	private UUID userId;

	@Column(nullable = false)
	private String title;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt = Instant.now();

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt = Instant.now();

	protected AssistantThread() {
	}

	/** id do client gửi lên (threadId cũ) hoặc server sinh; giữ nguyên để tin cũ vẫn trỏ đúng. */
	public AssistantThread(UUID id, UUID userId, String firstQuestion) {
		this.id = id;
		this.userId = userId;
		String q = firstQuestion == null ? "" : firstQuestion.strip();
		this.title = q.isEmpty() ? "Cuộc trò chuyện" : q.substring(0, Math.min(TITLE_MAX, q.length()));
	}

	public void touch() {
		this.updatedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getUserId() {
		return userId;
	}

	public String getTitle() {
		return title;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}
}
