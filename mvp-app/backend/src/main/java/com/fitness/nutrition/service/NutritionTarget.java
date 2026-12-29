package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.NutritionTargetResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Optional;

/**
 * Mức nên ăn mỗi ngày (design-thuc-don-v1 §6). Lớp thuần để test không cần Spring hay DB.
 *
 * Năng lượng nghỉ theo Mifflin-St Jeor (1990): 10×kg + 6,25×cm − 5×tuổi + s, s = +5 nam, −161 nữ. Có % mỡ (từ số đo
 * vòng) thì dùng Katch-McArdle: 370 + 21,6 × khối nạc, sát hơn với người nhiều cơ hay nhiều mỡ (design-dinh-duong-v1
 * §7.1b). Nhân hệ số vận
 * động theo số buổi tập mỗi tuần, rồi nhân theo mục tiêu. Đạm theo kg cân nặng, béo 25% năng lượng, tinh bột là phần
 * còn lại. Các hằng số là lựa chọn của spec, không phải ngưỡng y khoa; đổi thì đổi cả spec.
 */
public final class NutritionTarget {

	public record Inputs(BigDecimal weightKg, BigDecimal heightCm, Short birthYear, String gender,
			Short sessionsPerWeek, String goal, Double bodyFatPct) {
	}

	// Giới tính là ô tuỳ chọn ở onboarding: không nói thì lấy trung bình của hai mức (+5 và −161).
	private static final double S_MALE = 5;
	private static final double S_FEMALE = -161;
	private static final double S_UNKNOWN = -78;
	private static final int FLOOR_MALE = 1500;
	private static final int FLOOR_OTHER = 1200;
	private static final double FAT_SHARE = 0.25;

	private NutritionTarget() {
	}

	/** Thiếu cân nặng, chiều cao hay năm sinh thì không tính được: tab vẫn cộng tổng, chỉ không có mức để so. */
	public static Optional<NutritionTargetResponse> compute(Inputs in, int currentYear) {
		if (in.weightKg() == null || in.heightCm() == null || in.birthYear() == null) {
			return Optional.empty();
		}
		double kg = in.weightKg().doubleValue();
		double cm = in.heightCm().doubleValue();
		int age = currentYear - in.birthYear();
		// Mã lưu ở profiles.gender (web/mobile GENDERS): M, F, OTHER hoặc trống.
		boolean male = "M".equals(in.gender());
		double s = male ? S_MALE : "F".equals(in.gender()) ? S_FEMALE : S_UNKNOWN;
		BigDecimal activity = activityFactor(in.sessionsPerWeek());
		BigDecimal goalFactor = goalFactor(in.goal());

		boolean katch = in.bodyFatPct() != null;
		double bmr = katch ? 370 + 21.6 * kg * (1 - in.bodyFatPct() / 100) : 10 * kg + 6.25 * cm - 5 * age + s;
		int kcal = (int) Math.round(bmr * activity.doubleValue() * goalFactor.doubleValue() / 10) * 10;
		// Sàn an toàn: không gợi ý mức ăn thấp bất thường (đặc tả, mục rủi ro khi có dinh dưỡng).
		kcal = Math.max(kcal, floor(in.gender()));

		int protein = roundHalfUp(kg * proteinPerKg(in.goal()));
		int fat = roundHalfUp(kcal * FAT_SHARE / 9);
		int carb = Math.max(0, carbOf(kcal, protein, fat));

		int sessions = in.sessionsPerWeek() == null ? 0 : in.sessionsPerWeek();
		return Optional.of(new NutritionTargetResponse(kcal, protein, carb, fat, false,
				new NutritionTargetResponse.SuggestedResponse(kcal, protein, carb, fat),
				new NutritionTargetResponse.BasisResponse(in.weightKg(), in.heightCm(), age, in.gender(), sessions,
						in.goal(), activity, goalFactor, katch ? "KATCH" : "MIFFLIN",
						katch ? roundHalfUp(in.bodyFatPct()) : null)));
	}

	/** Sàn calo của gợi ý, cũng là sàn của mức tự đặt (design-dinh-duong-v1 §7.2). */
	public static int floor(String gender) {
		return "M".equals(gender) ? FLOOR_MALE : FLOOR_OTHER;
	}

	/** Tinh bột là phần calo còn lại sau đạm và béo. Âm khi đạm và béo đã vượt số calo. */
	public static int carbOf(int kcal, int proteinG, int fatG) {
		return roundHalfUp((kcal - proteinG * 4 - fatG * 9) / 4.0);
	}

	/** Onboarding bắt buộc chọn 2–6 buổi; null chỉ gặp ở tài khoản cũ, lấy mức thấp nhất cho khỏi gợi ý ăn dư. */
	private static BigDecimal activityFactor(Short sessions) {
		if (sessions == null || sessions <= 2) {
			return new BigDecimal("1.375");
		}
		return sessions <= 4 ? new BigDecimal("1.55") : new BigDecimal("1.725");
	}

	private static BigDecimal goalFactor(String goal) {
		return switch (goal == null ? "" : goal) {
			case "FAT_LOSS" -> new BigDecimal("0.85");
			case "MUSCLE", "STRENGTH" -> new BigDecimal("1.10");
			default -> new BigDecimal("1.00");
		};
	}

	private static double proteinPerKg(String goal) {
		return switch (goal == null ? "" : goal) {
			case "FAT_LOSS" -> 2.0;
			case "MUSCLE", "STRENGTH" -> 1.8;
			default -> 1.2;
		};
	}

	private static int roundHalfUp(double x) {
		return BigDecimal.valueOf(x).setScale(0, RoundingMode.HALF_UP).intValue();
	}
}
