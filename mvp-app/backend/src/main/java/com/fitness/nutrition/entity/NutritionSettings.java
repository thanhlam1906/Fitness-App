package com.fitness.nutrition.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Bảng nutrition_settings, V28. Chưa có dòng = mặc định: theo gợi ý, cả bốn bữa, Không ăn và Dị ứng trống. */
@Entity
@Table(name = "nutrition_settings")
public class NutritionSettings {

	public static final String[] ALL_MEALS = {"BREAKFAST", "LUNCH", "DINNER", "SNACK"};

	@Id
	@Column(name = "user_id")
	private UUID userId;

	@Column(name = "target_kcal")
	private Integer targetKcal;

	@Column(name = "target_protein_g")
	private Integer targetProteinG;

	@Column(name = "target_fat_g")
	private Integer targetFatG;

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(columnDefinition = "text[]", nullable = false)
	private String[] meals = ALL_MEALS.clone();

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(columnDefinition = "text[]", nullable = false)
	private String[] avoid = new String[0];

	@JdbcTypeCode(SqlTypes.ARRAY)
	@Column(columnDefinition = "text[]", nullable = false)
	private String[] allergies = new String[0];

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt = Instant.now();

	protected NutritionSettings() {
	}

	public NutritionSettings(UUID userId) {
		this.userId = userId;
	}

	/** Ba số đi cùng nhau: cả ba null là về mức gợi ý. */
	public void setTarget(Integer kcal, Integer proteinG, Integer fatG) {
		this.targetKcal = kcal;
		this.targetProteinG = proteinG;
		this.targetFatG = fatG;
		this.updatedAt = Instant.now();
	}

	public void setMeals(String[] meals) {
		this.meals = meals;
		this.updatedAt = Instant.now();
	}

	public void setAvoid(String[] avoid) {
		this.avoid = avoid;
		this.updatedAt = Instant.now();
	}

	public void setAllergies(String[] allergies) {
		this.allergies = allergies;
		this.updatedAt = Instant.now();
	}

	public boolean hasCustomTarget() {
		return targetKcal != null;
	}

	public UUID getUserId() {
		return userId;
	}

	public Integer getTargetKcal() {
		return targetKcal;
	}

	public Integer getTargetProteinG() {
		return targetProteinG;
	}

	public Integer getTargetFatG() {
		return targetFatG;
	}

	public String[] getMeals() {
		return meals;
	}

	public String[] getAvoid() {
		return avoid;
	}

	public String[] getAllergies() {
		return allergies;
	}
}
