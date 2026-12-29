package com.fitness.nutrition.dto;

import java.util.List;

/** Bữa ăn, Không ăn, Dị ứng. null = giữ nguyên: mỗi tấm sửa chỉ gửi một danh sách. */
public record NutritionPrefsRequest(List<String> meals, List<String> avoid, List<String> allergies) {
}
