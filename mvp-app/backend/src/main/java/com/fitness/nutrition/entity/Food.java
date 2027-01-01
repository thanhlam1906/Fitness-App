package com.fitness.nutrition.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Bảng foods, V25__nutrition.sql. Số là của MỘT khẩu phần (`portionLabel`), admin nhập kèm nguồn. */
@Entity
@Table(name = "foods")
public class Food {

	@Id
	@GeneratedValue
	private UUID id;

	@Column(name = "name_vi", nullable = false, unique = true)
	private String nameVi;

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

	@Column(nullable = false)
	private String source;

	@Column(nullable = false)
	private boolean active = true;

	/**
	 * MAIN, SIDE, FRUIT, DRINK, SWEET (V31), VEG rau (V33). Trợ lý lên thực đơn dựa vào loại: không tự chọn đồ ngọt, bữa chính có món
	 * chính, đồ uống giữ 1 ly. Mặc định MAIN là cách app làm trước khi có loại.
	 */
	@Column(nullable = false)
	private String kind = "MAIN";

	/** Nguyên liệu cách nhau bằng dấu phẩy (V32), để tránh món dính Không ăn, Dị ứng dù tên món không ghi. */
	@Column(nullable = false)
	private String ingredients = "";

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt = Instant.now();

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt = Instant.now();

	protected Food() {
	}

	public Food(String nameVi, String portionLabel, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG,
			BigDecimal fatG, String source) {
		apply(nameVi, portionLabel, kcal, proteinG, carbG, fatG, source);
	}

	public Food(String nameVi, String portionLabel, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG,
			BigDecimal fatG, String source, String kind) {
		this(nameVi, portionLabel, kcal, proteinG, carbG, fatG, source);
		this.kind = kind;
	}

	public void setKind(String kind) {
		this.kind = kind;
	}

	public String getKind() {
		return kind;
	}

	public void setIngredients(String ingredients) {
		this.ingredients = ingredients == null ? "" : ingredients.strip();
	}

	public String getIngredients() {
		return ingredients;
	}

	public void apply(String nameVi, String portionLabel, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG,
			BigDecimal fatG, String source) {
		this.nameVi = nameVi;
		this.portionLabel = portionLabel;
		this.kcal = kcal;
		this.proteinG = proteinG;
		this.carbG = carbG;
		this.fatG = fatG;
		this.source = source;
		this.updatedAt = Instant.now();
	}

	public void activate() {
		this.active = true;
		this.updatedAt = Instant.now();
	}

	public void deactivate() {
		this.active = false;
		this.updatedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public String getNameVi() {
		return nameVi;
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

	public String getSource() {
		return source;
	}

	public boolean isActive() {
		return active;
	}
}
