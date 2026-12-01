package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.NutritionTargetResponse;
import com.fitness.profile.entity.BodyMetric;
import com.fitness.profile.entity.Profile;
import com.fitness.profile.repository.BodyMetricRepository;
import com.fitness.profile.repository.ProfileRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/** Đọc hồ sơ và số đo của người tập rồi đưa vào NutritionTarget. Chỉ đọc bảng của profile, không ghi. */
@Service
public class NutritionService {

	private final ProfileRepository profiles;
	private final BodyMetricRepository bodyMetrics;

	public NutritionService(ProfileRepository profiles, BodyMetricRepository bodyMetrics) {
		this.profiles = profiles;
		this.bodyMetrics = bodyMetrics;
	}

	public Optional<NutritionTargetResponse> target(UUID userId) {
		Profile profile = profiles.findById(userId).orElse(null);
		if (profile == null) {
			return Optional.empty();
		}
		// Một lần đo có thể chỉ ghi cân nặng (Lịch sử cân nặng): chiều cao lấy lần gần nhất có ghi chiều cao. Mỗi thứ
		// một truy vấn trả một dòng: tab gọi 7 ngày một lượt, không đọc cả lịch sử số đo mỗi lần (review hiệu năng 12-01).
		BigDecimal weight = bodyMetrics.findFirstByUserIdAndWeightKgNotNullOrderByMeasuredOnDesc(userId)
				.map(BodyMetric::getWeightKg).orElse(null);
		BigDecimal height = bodyMetrics.findFirstByUserIdAndHeightCmNotNullOrderByMeasuredOnDesc(userId)
				.map(BodyMetric::getHeightCm).orElse(null);
		return NutritionTarget.compute(new NutritionTarget.Inputs(weight, height, profile.getBirthYear(),
				profile.getGender(), profile.getSessionsPerWeek(), profile.getGoal()), LocalDate.now().getYear());
	}
}
