package com.fitness.assistant.dto;

import java.util.List;
import java.util.UUID;

/**
 * Thẻ chấm form của một bài (design-cham-form-chat-v1 §5.1): góc cần quay lấy từ khớp admin bật, hướng dẫn quay là JSON
 * admin nhập (web/mobile đã có hàm đọc). Mọi chữ trong thẻ đến từ DB, không do model viết.
 */
public record FormCheckStartResponse(UUID exerciseId, String nameEn, List<String> neededViews, String filmingGuide) {
}
