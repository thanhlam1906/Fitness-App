package com.fitness.nutrition.service;

import com.fitness.nutrition.dto.NutritionTargetResponse;
import com.fitness.profile.entity.BodyMetric;
import com.fitness.nutrition.entity.NutritionSettings;
import com.fitness.nutrition.repository.NutritionSettingsRepository;
import com.fitness.profile.entity.Profile;
import com.fitness.profile.service.BodyFat;
import com.fitness.profile.repository.BodyMetricRepository;
import com.fitness.profile.repository.ProfileRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Mức ăn đang dùng: số tự đặt nếu có, không thì gợi ý từ hồ sơ và số đo qua NutritionTarget. Chỉ đọc bảng của
 * profile, không ghi.
 */
@Service
public class NutritionService {

	private final ProfileRepository profiles;
	private final BodyMetricRepository bodyMetrics;
	private final NutritionSettingsRepository settings;

	public NutritionService(ProfileRepository profiles, BodyMetricRepository bodyMetrics,
			NutritionSettingsRepository settings) {
		this.profiles = profiles;
		this.bodyMetrics = bodyMetrics;
		this.settings = settings;
	}

	// ponytail: mỗi lần gọi tới 7 truy vấn một dòng, tab gọi 7 ngày một lượt; gộp thành một truy vấn lấy số mới nhất
	// từng cột nếu đo thấy chậm.
	public Optional<NutritionTargetResponse> target(UUID userId) {
		Optional<NutritionTargetResponse> suggested = suggested(userId);
		NutritionSettings own = settings.findById(userId).orElse(null);
		if (own == null || !own.hasCustomTarget()) {
			return suggested;
		}
		// Số tự đặt giữ nguyên khi cân nặng hay mục tiêu đổi; gợi ý đi kèm để tấm sửa hiện "Gợi ý N".
		int kcal = own.getTargetKcal();
		int protein = own.getTargetProteinG();
		int fat = own.getTargetFatG();
		return Optional.of(new NutritionTargetResponse(kcal, protein, Math.max(0, NutritionTarget.carbOf(kcal, protein, fat)),
				fat, true, suggested.map(NutritionTargetResponse::suggested).orElse(null),
				suggested.map(NutritionTargetResponse::basis).orElse(null)));
	}

	private Optional<NutritionTargetResponse> suggested(UUID userId) {
		Profile profile = profiles.findById(userId).orElse(null);
		if (profile == null) {
			return Optional.empty();
		}
		// Một lần đo có thể chỉ ghi cân nặng (Lịch sử cân nặng): chiều cao, các vòng lấy lần gần nhất có ghi chỉ số đó. Mỗi thứ
		// một truy vấn trả một dòng: tab gọi 7 ngày một lượt, không đọc cả lịch sử số đo mỗi lần (review hiệu năng 12-01).
		BigDecimal weight = bodyMetrics.findFirstByUserIdAndWeightKgNotNullOrderByMeasuredOnDesc(userId)
				.map(BodyMetric::getWeightKg).orElse(null);
		BigDecimal height = bodyMetrics.findFirstByUserIdAndHeightCmNotNullOrderByMeasuredOnDesc(userId)
				.map(BodyMetric::getHeightCm).orElse(null);
		BigDecimal waist = bodyMetrics.findFirstByUserIdAndWaistCmNotNullOrderByMeasuredOnDesc(userId)
				.map(BodyMetric::getWaistCm).orElse(null);
		BigDecimal neck = bodyMetrics.findFirstByUserIdAndNeckCmNotNullOrderByMeasuredOnDesc(userId)
				.map(BodyMetric::getNeckCm).orElse(null);
		BigDecimal hip = bodyMetrics.findFirstByUserIdAndHipCmNotNullOrderByMeasuredOnDesc(userId)
				.map(BodyMetric::getHipCm).orElse(null);
		OptionalDouble bodyFat = BodyFat.percent(height, waist, neck, hip, profile.getGender());
		return NutritionTarget.compute(new NutritionTarget.Inputs(weight, height, profile.getBirthYear(),
				profile.getGender(), profile.getSessionsPerWeek(), profile.getGoal(),
				bodyFat.isPresent() ? bodyFat.getAsDouble() : null), LocalDate.now().getYear());
	}
}
