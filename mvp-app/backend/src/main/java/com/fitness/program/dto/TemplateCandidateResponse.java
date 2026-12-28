package com.fitness.program.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * §5.1 ke-hoach-chi-tiet-chuc-nang-v1.md: "Người dùng xem cấu trúc rồi xác
 * nhận" — nên candidate mang theo cả cấu trúc chu kỳ, không chỉ tên. Màn chọn
 * chương trình cũng lấy danh sách bài cần mức tạ khởi điểm từ đây, thay vì
 * bắt người dùng gõ tay slug.
 */
public record TemplateCandidateResponse(
		UUID id,
		String slug,
		String name,
		String methodology,
		short sessionsMin,
		short sessionsMax,
		List<String> requiredEquipment,
		boolean matchesSessions,
		List<CycleDayResponse> days,
		ProgressionResponse progression) {

	public record CycleDayResponse(int order, String label, List<CycleExerciseResponse> exercises) {
	}

	/**
	 * needsLoad = bài dùng thiết bị (bodyweight có equipment rỗng → tăng tiến bằng rep, không nhập tạ).
	 * muscleGroups: nhóm đầu là cơ chính, màn chi tiết tô hình cơ từ đây. incrementKg null = bài không tự tăng tạ.
	 * exerciseId để mở hướng dẫn bài, imageVersion để trình duyệt giữ ảnh; cả hai null khi bài chưa có trong thư viện.
	 */
	public record CycleExerciseResponse(
			String slug, String name, int sets, int repsMin, int repsMax, int restSec, boolean needsLoad,
			List<String> muscleGroups, BigDecimal incrementKg, UUID exerciseId, Instant imageVersion) {
	}

	/**
	 * Ngưỡng giảm tạ của template, để màn chi tiết nói đúng con số engine dùng: hụt rep từ missedSetsToDeload set,
	 * failStreakToDeload buổi liền thì giảm deloadPct phần trăm (DoubleProgressionRule).
	 */
	public record ProgressionResponse(int missedSetsToDeload, int failStreakToDeload, double deloadPct) {
	}
}
