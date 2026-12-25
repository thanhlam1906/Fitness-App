package com.fitness.assistant.service;

import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.dto.MealTotalsResponse;
import com.fitness.nutrition.service.NutrientSum;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * Câu chữ quanh thẻ ảnh hưởng, do code viết từ số code tính (design-thuc-don-v1 §8). Số in kiểu Việt ("2.350"):
 * NumberGuard coi "2.350" khác "2350", nên mọi số model được dùng phải có sẵn đúng dạng này trong kết quả tool.
 */
public final class MealImpactText {

	private MealImpactText() {
	}

	static String vi(int n) {
		return NumberFormat.getIntegerInstance(Locale.forLanguageTag("vi-VN")).format(n);
	}

	static String names(MealImpactResponse impact) {
		return impact.items().stream().map(MealImpactResponse.ItemResponse::nameVi).collect(Collectors.joining(" và "));
	}

	/** "cả ngày dự kiến 2.750 / 2.810 calo"; thiếu mức nên ăn thì bỏ vế " / …". */
	static String dayTotal(MealImpactResponse impact) {
		String target = impact.target() == null ? "" : " / " + vi(impact.target().kcal());
		return "cả ngày dự kiến " + vi(impact.after().kcal()) + target + " calo";
	}

	/** Câu mẫu khi câu của model không qua được kiểm số: giữ thẻ, thay lời. */
	static String fallback(MealImpactResponse impact) {
		return "Nếu ăn thêm " + names(impact) + ", " + dayTotal(impact) + ".";
	}

	/** Tổng khi ăn đủ các món đang có trên thẻ, đưa cho model cạnh số của riêng từng món. */
	public static String together(MealImpactResponse all) {
		return "Nếu ăn cả " + names(all) + ": " + dayTotal(all)
				+ (all.target() == null ? "" : ", " + leftOrOver(all) + " calo") + ".";
	}

	/** "còn 1.522" hay "vượt 150" so với mức nên ăn. Có sẵn số này thì model khỏi tự trừ. */
	private static String leftOrOver(MealImpactResponse impact) {
		int diff = impact.target().kcal() - impact.after().kcal();
		return diff >= 0 ? "còn " + vi(diff) : "vượt " + vi(-diff);
	}

	/** Số đưa cho model (kết quả tool) và làm căn cứ NumberGuard, đã in kiểu Việt. */
	public static String facts(MealImpactResponse impact) {
		StringBuilder s = new StringBuilder();
		// Calo và 3 chất của chính món theo khẩu phần: câu "phở bò bao nhiêu calo" cần số này, không chỉ tổng cả ngày.
		impact.items().forEach(i -> {
			MealTotalsResponse t = new NutrientSum().add(i.servings(), i.kcal(), i.proteinG(), i.carbG(), i.fatG()).total();
			s.append("Món: ").append(i.nameVi()).append(", ").append(servings(i.servings())).append(" khẩu phần (")
					.append(i.portionLabel()).append(") = ").append(vi(t.kcal())).append(" calo, đạm ").append(t.proteinG())
					.append(" g, tinh bột ").append(t.carbG()).append(" g, béo ").append(t.fatG()).append(" g. ");
		});
		MealTotalsResponse b = impact.before();
		MealTotalsResponse a = impact.after();
		s.append("Cả ngày trước khi ăn: ").append(vi(b.kcal())).append(" calo; sau khi ăn: ").append(vi(a.kcal()))
				.append(" calo. Đạm ").append(b.proteinG()).append(" → ").append(a.proteinG()).append(" g, tinh bột ")
				.append(b.carbG()).append(" → ").append(a.carbG()).append(" g, béo ").append(b.fatG()).append(" → ")
				.append(a.fatG()).append(" g. ");
		if (impact.target() == null) {
			s.append("Chưa có mức nên ăn vì hồ sơ thiếu số đo.");
		} else {
			s.append("Mức nên ăn: ").append(vi(impact.target().kcal())).append(" calo; ").append(leftOrOver(impact))
					.append(" calo.");
		}
		return s.toString();
	}

	private static String servings(BigDecimal s) {
		return s.stripTrailingZeros().toPlainString().replace('.', ',');
	}
}
