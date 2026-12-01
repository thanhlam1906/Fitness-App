package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.MealTotalsResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;

/** Cộng calo và 3 chất của nhiều món (khẩu phần × số một khẩu phần) bằng BigDecimal, chỉ làm tròn ở cuối. */
public final class NutrientSum {

	private BigDecimal kcal = BigDecimal.ZERO;
	private BigDecimal protein = BigDecimal.ZERO;
	private BigDecimal carb = BigDecimal.ZERO;
	private BigDecimal fat = BigDecimal.ZERO;

	/** Bắt đầu từ một tổng đã làm tròn: "sau khi thêm" = đúng số "trước" người tập đang thấy + các món mới. */
	public static NutrientSum from(MealTotalsResponse base) {
		NutrientSum sum = new NutrientSum();
		sum.kcal = BigDecimal.valueOf(base.kcal());
		sum.protein = BigDecimal.valueOf(base.proteinG());
		sum.carb = BigDecimal.valueOf(base.carbG());
		sum.fat = BigDecimal.valueOf(base.fatG());
		return sum;
	}

	public NutrientSum add(BigDecimal servings, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbG, BigDecimal fatG) {
		this.kcal = this.kcal.add(servings.multiply(kcal));
		this.protein = this.protein.add(servings.multiply(proteinG));
		this.carb = this.carb.add(servings.multiply(carbG));
		this.fat = this.fat.add(servings.multiply(fatG));
		return this;
	}

	public MealTotalsResponse total() {
		return new MealTotalsResponse(round(kcal), round(protein), round(carb), round(fat));
	}

	private static int round(BigDecimal x) {
		return x.setScale(0, RoundingMode.HALF_UP).intValue();
	}
}
