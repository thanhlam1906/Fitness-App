package com.fitness.assistant.dto;

import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.review.dto.ReviewResponse;
import java.util.List;

/**
 * Thẻ đi kèm một tin của trợ lý. kind quyết trường nào có giá trị:
 * EXERCISE_GUIDE → exercises; EXERCISE_PICK → picks; FORM_CHECK_START → formCheck; FORM_CHECK_RESULT → review;
 * MEAL_IMPACT → mealImpact (thẻ "Nếu ăn thêm", design-thuc-don-v1 §8.2); PHOTO → tin người tập gửi ảnh món ăn;
 * MEAL_PLAN → mealPlan (thực đơn trợ lý đề xuất, design-dinh-duong-v1 §7.3);
 * GONE → bài hay lần chấm của thẻ không còn. Một record thay cho cây kiểu con: JSON phẳng, client đọc theo kind.
 */
public record CardResponse(
		String kind, List<ExerciseCardResponse> exercises, List<ExercisePickResponse> picks,
		FormCheckStartResponse formCheck, ReviewResponse review, Integer videoCount, MealImpactResponse mealImpact,
		MealPlanResponse mealPlan) {

	public static final String EXERCISE_GUIDE = "EXERCISE_GUIDE";
	public static final String EXERCISE_PICK = "EXERCISE_PICK";
	public static final String FORM_CHECK_START = "FORM_CHECK_START";
	public static final String FORM_CHECK_RESULT = "FORM_CHECK_RESULT";
	public static final String GONE = "GONE";
	/** Tin của người tập gửi kèm video ở ô nhập: chỉ lưu số video, không lưu tên file (design-nhan-bai-video-v1 §5). */
	public static final String VIDEOS = "VIDEOS";
	public static final String MEAL_IMPACT = "MEAL_IMPACT";
	/** Tin của người tập gửi ảnh món ăn: không lưu ảnh, chỉ đánh dấu là có gửi (design-thuc-don-v1 §8.1). */
	public static final String PHOTO = "PHOTO";
	public static final String MEAL_PLAN = "MEAL_PLAN";

	public static CardResponse guide(List<ExerciseCardResponse> exercises) {
		return new CardResponse(EXERCISE_GUIDE, exercises, null, null, null, null, null, null);
	}

	public static CardResponse pick(List<ExercisePickResponse> picks) {
		return new CardResponse(EXERCISE_PICK, null, picks, null, null, null, null, null);
	}

	public static CardResponse start(FormCheckStartResponse formCheck) {
		return new CardResponse(FORM_CHECK_START, null, null, formCheck, null, null, null, null);
	}

	public static CardResponse result(ReviewResponse review) {
		return new CardResponse(FORM_CHECK_RESULT, null, null, null, review, null, null, null);
	}

	public static CardResponse gone() {
		return new CardResponse(GONE, null, null, null, null, null, null, null);
	}

	public static CardResponse videos(int count) {
		return new CardResponse(VIDEOS, null, null, null, null, count, null, null);
	}

	public static CardResponse mealImpact(MealImpactResponse impact) {
		return new CardResponse(MEAL_IMPACT, null, null, null, null, null, impact, null);
	}

	public static CardResponse mealPlan(MealPlanResponse plan) {
		return new CardResponse(MEAL_PLAN, null, null, null, null, null, null, plan);
	}

	public static CardResponse photo() {
		return new CardResponse(PHOTO, null, null, null, null, null, null, null);
	}
}
