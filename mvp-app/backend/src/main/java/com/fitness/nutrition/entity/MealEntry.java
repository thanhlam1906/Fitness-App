package com.fitness.nutrition.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Bảng meal_entries, V25__nutrition.sql: một món trong thực đơn một ngày. Tên và 4 số chụp lại từ Food lúc thêm,
 * nên admin sửa hay xoá món thì ngày cũ vẫn giữ số cũ (design-thuc-don-v1 §7.1).
 */
@Entity
@Table(name = "meal_entries")
public class MealEntry {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "user_id", nullable = false)
	private UUID userId;

	@Column(name = "eat_date", nullable = false)
	private LocalDate eatDate;

	@Column(nullable = false)
	private String meal;

	@Column(name = "food_id", nullable = false)
	private UUID foodId;

	@Column(nullable = false)
	private BigDecimal servings;

	@Column(nullable = false)
	private boolean eaten;

	@Column(name = "food_name", nullable = false)
	private String foodName;

	@Column(name = "portion_label", nullable = false)
	private String portionLabel;

	@Column(nullable = false)
	private BigDecimal kcal;

	@Column(name = "protein_g", nullable = false)
	private BigDecimal proteinG;

	@Column(name = "carb_g", nullable = false)
	private BigDecimal carbG;

	@Column(name = "fat_g", nullable = false)
	private BigDecimal fatG;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt = Instant.now();

	protected MealEntry() {
	}

	public MealEntry(UUID userId, LocalDate eatDate, String meal, BigDecimal servings, boolean eaten, UUID foodId,
			String foodName, String portionLabel, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG, BigDecimal fatG) {
		this.userId = userId;
		this.eatDate = eatDate;
		this.meal = meal;
		this.servings = servings;
		this.eaten = eaten;
		this.foodId = foodId;
		this.foodName = foodName;
		this.portionLabel = portionLabel;
		this.kcal = kcal;
		this.proteinG = proteinG;
		this.carbG = carbG;
		this.fatG = fatG;
	}

	public void setMeal(String meal) {
		this.meal = meal;
	}

	public void setServings(BigDecimal servings) {
		this.servings = servings;
	}

	public void setEaten(boolean eaten) {
		this.eaten = eaten;
	}

	public UUID getId() {
		return id;
	}

	public UUID getUserId() {
		return userId;
	}

	public LocalDate getEatDate() {
		return eatDate;
	}

	public String getMeal() {
		return meal;
	}

	public UUID getFoodId() {
		return foodId;
	}

	public BigDecimal getServings() {
		return servings;
	}

	public boolean isEaten() {
		return eaten;
	}

	public String getFoodName() {
		return foodName;
	}

	public String getPortionLabel() {
		return portionLabel;
	}

	public BigDecimal getKcal() {
		return kcal;
	}

	public BigDecimal getProteinG() {
		return proteinG;
	}

	public BigDecimal getCarbG() {
		return carbG;
	}

	public BigDecimal getFatG() {
		return fatG;
	}
}
