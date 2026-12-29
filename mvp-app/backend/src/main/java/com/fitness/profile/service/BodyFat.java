package com.fitness.profile.service;

import com.fitness.profile.dto.BodyFatResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.OptionalDouble;

/**
 * % mỡ cơ thể theo công thức Hải quân Mỹ (Hodgdon và Beckett 1984), đơn vị cm. Chỉ cần thước dây nên người dùng tự đo
 * được; sai lệch thường 3 tới 4 điểm % so với máy đo, đủ để tính mức ăn sát hơn công thức chỉ theo cân nặng.
 * Kết quả ngoài 3 tới 60% coi là đo nhầm, không dùng (design-dinh-duong-v1 §7.1b).
 */
public final class BodyFat {

	private static final double MIN_PCT = 3;
	private static final double MAX_PCT = 60;

	private BodyFat() {
	}

	/** Số chưa làm tròn; rỗng khi thiếu số đo, giới tính không phải M hay F, hoặc kết quả ngoài 3 tới 60%. */
	public static OptionalDouble percent(
			BigDecimal heightCm, BigDecimal waistCm, BigDecimal neckCm, BigDecimal hipCm, String gender) {
		BodyFatResponse r = estimate(heightCm, waistCm, neckCm, hipCm, gender);
		return "OK".equals(r.status()) ? OptionalDouble.of(raw(heightCm, waistCm, neckCm, hipCm, gender))
				: OptionalDouble.empty();
	}

	public static BodyFatResponse estimate(
			BigDecimal heightCm, BigDecimal waistCm, BigDecimal neckCm, BigDecimal hipCm, String gender) {
		if (heightCm == null || waistCm == null || neckCm == null) {
			return new BodyFatResponse(null, "MISSING");
		}
		if (!"M".equals(gender) && !"F".equals(gender)) {
			return new BodyFatResponse(null, "NEED_GENDER");
		}
		if ("F".equals(gender) && hipCm == null) {
			return new BodyFatResponse(null, "MISSING");
		}
		double pct = raw(heightCm, waistCm, neckCm, hipCm, gender);
		// Eo nhỏ hơn cổ cho log của số âm (NaN): cũng là đo nhầm.
		if (Double.isNaN(pct) || pct < MIN_PCT || pct > MAX_PCT) {
			return new BodyFatResponse(null, "OUT_OF_RANGE");
		}
		return new BodyFatResponse(BigDecimal.valueOf(pct).setScale(0, RoundingMode.HALF_UP).intValue(), "OK");
	}

	private static double raw(BigDecimal heightCm, BigDecimal waistCm, BigDecimal neckCm, BigDecimal hipCm, String gender) {
		double h = heightCm.doubleValue();
		double w = waistCm.doubleValue();
		double n = neckCm.doubleValue();
		if ("M".equals(gender)) {
			return 495 / (1.0324 - 0.19077 * Math.log10(w - n) + 0.15456 * Math.log10(h)) - 450;
		}
		return 495 / (1.29579 - 0.35004 * Math.log10(w + hipCm.doubleValue() - n) + 0.22100 * Math.log10(h)) - 450;
	}
}
