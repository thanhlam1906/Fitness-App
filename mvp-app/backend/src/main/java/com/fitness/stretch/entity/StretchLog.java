package com.fitness.stretch.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Bảng stretch_logs, V29: người dùng giãn xong một bài trong một ngày. Ghi qua StretchLogRepository.markDone. */
@Entity
@Table(name = "stretch_logs")
public class StretchLog {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "user_id", nullable = false)
	private UUID userId;

	@Column(name = "done_on", nullable = false)
	private LocalDate doneOn;

	@Column(name = "exercise_id", nullable = false)
	private UUID exerciseId;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	protected StretchLog() {
	}

	public UUID getExerciseId() {
		return exerciseId;
	}
}
