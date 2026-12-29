package com.fitness.profile.dto;

import com.fitness.profile.entity.BodyMetric;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.function.Function;

public record BodyMetricResponse(
		BigDecimal heightCm, BigDecimal weightKg, BigDecimal waistCm, BigDecimal neckCm, BigDecimal hipCm,
		LocalDate measuredOn) {

	public static BodyMetricResponse of(BodyMetric m) {
		return new BodyMetricResponse(m.getHeightCm(), m.getWeightKg(), m.getWaistCm(), m.getNeckCm(), m.getHipCm(),
				m.getMeasuredOn());
	}

	/**
	 * Số mới nhất của từng chỉ số, từ `all` xếp mới trước. Mỗi lần cập nhật có thể chỉ gửi một
	 * chỉ số (màn Lịch sử cân nặng chỉ gửi cân nặng) nên lấy nguyên dòng mới nhất là mất chỉ số
	 * kia (code-reviewer 09-29 #3). measuredOn = lần đo gần nhất. Không có lần đo nào → null.
	 */
	public static BodyMetricResponse latestOf(List<BodyMetric> all) {
		if (all.isEmpty()) {
			return null;
		}
		return new BodyMetricResponse(latest(all, BodyMetric::getHeightCm), latest(all, BodyMetric::getWeightKg),
				latest(all, BodyMetric::getWaistCm), latest(all, BodyMetric::getNeckCm), latest(all, BodyMetric::getHipCm),
				all.get(0).getMeasuredOn());
	}

	private static BigDecimal latest(List<BodyMetric> all, Function<BodyMetric, BigDecimal> metric) {
		return all.stream().map(metric).filter(Objects::nonNull).findFirst().orElse(null);
	}
}
