package com.fitness.content.entity;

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
 * Bảng exercises, V1__init.sql. filming_guide giữ raw JSON text; form admin ghép JSON từ các ô
 * (doc/design-anh-bai-tap-v1.md §5). Ảnh minh hoạ ở bảng exercise_images, khoá theo slug.
 */
@Entity
@Table(name = "exercises")
public class Exercise {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(nullable = false, unique = true)
	private String slug;

	@Column(name = "name_en", nullable = false)
	private String nameEn;

	@Column(name = "name_vi")
	private String nameVi;

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(name = "muscle_groups", columnDefinition = "text[]", nullable = false)
	private String[] muscleGroups = new String[0];

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(columnDefinition = "text[]", nullable = false)
	private String[] equipment = new String[0];

	@Column
	private String description;

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "filming_guide", columnDefinition = "jsonb")
	private String filmingGuide;

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(name = "steps_vi", columnDefinition = "text[]", nullable = false)
	private String[] stepsVi = new String[0];

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(name = "mistakes_vi", columnDefinition = "text[]", nullable = false)
	private String[] mistakesVi = new String[0];

	@Column(nullable = false)
	private boolean analyzable;

	/** SQUAT | PUSHUP | LUNGE | null: analyzer loại video rõ ràng là nhóm động tác khác (design-cham-form-chat-v1 §5.3). */
	@Column(name = "movement_family")
	private String movementFamily;

	@Column(name = "is_active", nullable = false)
	private boolean active = true;

	// Bài nhập từ bộ dữ liệu ngoài, chưa admin duyệt: cũng is_active = false nhưng khác "đã xoá" (trợ lý vẫn tra được).
	@Column(name = "is_draft", nullable = false)
	private boolean draft;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt = Instant.now();

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt = Instant.now();

	protected Exercise() {
	}

	public Exercise(
			String slug, String nameEn, String nameVi, String[] muscleGroups,
			String[] equipment, String description, String filmingGuide, boolean analyzable) {
		this(slug, nameEn, nameVi, muscleGroups, equipment, description, filmingGuide, analyzable,
				new String[0], new String[0]);
	}

	public Exercise(
			String slug, String nameEn, String nameVi, String[] muscleGroups,
			String[] equipment, String description, String filmingGuide, boolean analyzable,
			String[] stepsVi, String[] mistakesVi) {
		this.slug = slug;
		this.nameEn = nameEn;
		this.nameVi = nameVi;
		this.muscleGroups = muscleGroups;
		this.equipment = equipment;
		this.description = description;
		this.filmingGuide = filmingGuide;
		this.analyzable = analyzable;
		this.stepsVi = stepsVi;
		this.mistakesVi = mistakesVi;
	}

	public void update(
			String nameEn, String nameVi, String[] muscleGroups, String[] equipment,
			String description, String filmingGuide, String[] stepsVi, String[] mistakesVi, boolean active) {
		this.nameEn = nameEn;
		this.nameVi = nameVi;
		this.muscleGroups = muscleGroups;
		this.equipment = equipment;
		this.description = description;
		this.filmingGuide = filmingGuide;
		this.stepsVi = stepsVi;
		this.mistakesVi = mistakesVi;
		this.active = active;
		// Bật bài tức là admin đã duyệt; lưu mà vẫn tắt thì giữ nguyên trạng thái chưa duyệt.
		if (active) {
			this.draft = false;
		}
		this.updatedAt = Instant.now();
	}

	/** "Xoá" bài: chưa duyệt cũng thành đã xoá, không quay về danh sách chờ duyệt. */
	public void deactivate() {
		this.active = false;
		this.draft = false;
		this.updatedAt = Instant.now();
	}

	/** FormCheckService gọi mỗi khi khớp cần kiểm đổi: bài chấm được khi còn khớp đang bật. */
	public void markAnalyzable(boolean analyzable) {
		this.analyzable = analyzable;
		this.updatedAt = Instant.now();
	}

	/** Đổi ảnh minh hoạ (ExerciseImageService) cũng tính là sửa bài. */
	public void touch() {
		this.updatedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public String getSlug() {
		return slug;
	}

	public String getNameEn() {
		return nameEn;
	}

	public String getNameVi() {
		return nameVi;
	}

	public String[] getMuscleGroups() {
		return muscleGroups;
	}

	public String[] getEquipment() {
		return equipment;
	}

	public String getDescription() {
		return description;
	}

	public String getFilmingGuide() {
		return filmingGuide;
	}

	public String[] getStepsVi() {
		return stepsVi;
	}

	public String[] getMistakesVi() {
		return mistakesVi;
	}

	public boolean isAnalyzable() {
		return analyzable;
	}

	public String getMovementFamily() {
		return movementFamily;
	}

	public void setMovementFamily(String movementFamily) {
		this.movementFamily = movementFamily;
	}

	public boolean isActive() {
		return active;
	}

	public boolean isDraft() {
		return draft;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}
}
